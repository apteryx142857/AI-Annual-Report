"""Read DSH's optional event-row SQLite store without opening a DSH writer."""

import hashlib
import io
import json
import shutil
import sqlite3
import tempfile
import uuid
from contextlib import ExitStack, closing, contextmanager
from pathlib import Path

from scan import zstd_module

MAX_BYTES = 256 * 1024 * 1024  # DSH's uncompressed cold archive limit


def _revision(path):
    info = path.lstat()
    return info.st_ino, info.st_size, info.st_mtime_ns


@contextmanager
def _reader(path, wal):
    # immutable skips WAL. A normal mode=ro open can write a -shm file, so
    # replay a live WAL only in a private directory and let SQLite rebuild -shm.
    with ExitStack() as stack:
        options = "?mode=ro&immutable=1"
        if wal.is_file() and wal.stat().st_size:
            folder = Path(
                stack.enter_context(tempfile.TemporaryDirectory(prefix="dsh-read-"))
            )
            before = {}
            for source in (path, wal):
                before[source] = _revision(source)
                dest = folder / source.name
                shutil.copyfile(source, dest, follow_symlinks=False)
                if dest.is_symlink():
                    raise ValueError("DSH SQLite 文件是符号链接。")
            if any(_revision(p) != revision for p, revision in before.items()):
                raise ValueError("DSH SQLite 在复制时发生变化，请稍后重试。")
            path = folder / path.name
            options = "?mode=ro"
        db = stack.enter_context(
            closing(sqlite3.connect(path.absolute().as_uri() + options, uri=True))
        )
        db.execute("PRAGMA query_only=ON")
        db.execute("PRAGMA temp_store=MEMORY")
        yield db


@contextmanager
def _zstd(file):
    zstd = zstd_module()
    try:
        with io.BufferedReader(zstd.open(file, "rb")) as stream:
            yield stream
    except zstd.ZstdError:
        raise ValueError("DSH Zstandard 数据损坏。") from None


def _archived(folder, locator, header):
    archive, digest, size = locator
    if not isinstance(archive, str) or str(uuid.UUID(archive)) != archive:
        raise ValueError
    path = folder / (archive + ".jsonl.zst")
    if folder.is_symlink() or path.is_symlink() or not path.is_file():
        raise ValueError
    if not 0 < size <= MAX_BYTES + 1024 * 1024 or path.stat().st_size != size:
        raise ValueError
    with path.open("rb") as file:
        if hashlib.file_digest(file, "sha256").hexdigest() != digest:
            raise ValueError
        file.seek(0)
        with _zstd(file) as stream:
            remaining = MAX_BYTES
            while line := stream.readline(remaining + 1):
                if len(line) > remaining or not line.endswith(b"\n"):
                    raise ValueError
                item = json.loads(line)
                if remaining == MAX_BYTES:
                    # DSH fills this default when archiving older headers.
                    if {"delegationDepth": 0, **item} != {
                        "delegationDepth": 0,
                        **header,
                    }:
                        raise ValueError
                else:
                    yield item
                remaining -= len(line)


def _inline(db, session_id):
    # The view resolves a fork's parent ranges and excludes later parent writes.
    rows = db.execute(
        "SELECT seq, type, time, codec, data, surface_op, source_seqs, ignorable "
        "FROM session_events WHERE session_id=? ORDER BY seq",
        (session_id,),
    )
    for seq, kind, time, codec, data, surface, sources, ignorable in rows:
        if codec == 1 and isinstance(data, bytes):
            with _zstd(io.BytesIO(data)) as stream:
                data = stream.read(MAX_BYTES + 1)
                if len(data) > MAX_BYTES:
                    raise ValueError
        elif codec != 0 or not isinstance(data, str):
            raise ValueError
        event = {"seq": seq, "type": kind, "time": time, "data": json.loads(data)}
        if surface is not None:
            if not isinstance(surface, str):
                raise ValueError
            event["surfaceOp"] = (
                json.loads(surface) if surface.startswith("{") else surface
            )
        if sources is not None:
            event["sourceEventSeqs"] = json.loads(sources)
        if ignorable:
            event["ignorable"] = True
        yield event


def _events(db, path, header, count, locator):
    try:
        if locator:
            events = _archived(path.with_suffix(".sqlite.cold"), locator, header)
        else:
            events = _inline(db, header["id"])
        seen = 0
        for event in events:
            if not isinstance(event, dict) or event.get("seq") != seen:
                raise ValueError
            seen += 1
            yield event
        if seen != count:
            raise ValueError
    except (OSError, EOFError, sqlite3.Error, ValueError, TypeError, RecursionError):
        raise ValueError("无法读取 DSH SQLite 会话事件或冷归档。") from None


def sessions(root: Path):
    """Yield logical headers and complete event streams. Consume each before advancing."""
    path = root / ".segments" / "sessions.sqlite"
    wal = path.with_name(path.name + "-wal")
    try:
        if (
            any(p.is_symlink() for p in (root, path.parent, path, wal))
            or not path.is_file()
        ):
            return
        with _reader(path, wal) as db:
            application = db.execute("PRAGMA application_id").fetchone()[0]
            version = db.execute("PRAGMA user_version").fetchone()[0]
            if application != 0x44535043 or version not in (2, 3):
                raise ValueError("不支持的 DSH SQLite 数据库格式。")
            rows = db.execute(
                "SELECT session_id, header, inherited_count, head_segment_id, event_count "
                "FROM session_heads ORDER BY session_id"
            )
            for session_id, raw, inherited, segment, count in rows:
                try:
                    header = json.loads(raw)
                except (TypeError, ValueError, RecursionError):
                    continue
                if not isinstance(header, dict) or header.get("id") != session_id:
                    continue
                if header.get("version") != 4 or not isinstance(
                    header.get("isSeeded"), bool
                ):
                    continue
                if header.get("isSeeded"):
                    header["inheritedEventCount"] = inherited
                elif inherited:
                    continue
                locator = None
                if version == 3:
                    locator = db.execute(
                        "SELECT archive, sha256, bytes FROM cold_segments WHERE segment_id=?",
                        (segment,),
                    ).fetchone()
                yield header, _events(db, path, header, count, locator)
    except (OSError, sqlite3.Error):
        raise ValueError("无法读取 DSH SQLite 数据库。") from None

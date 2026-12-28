"""Read local sources and wrap a single portable summary for transfer."""

from __future__ import annotations

import contextlib
import ctypes as ct
import ctypes.util
import gzip
import io
import os
import stat
import tarfile
import tempfile
import unicodedata
import zipfile
import zlib
from pathlib import Path

from scan_dsh import LOG as DSH_LOG

MAX_ENTRIES = 100_000
MAX_MEMBER_BYTES = 2 << 30
MAX_TOTAL_BYTES = 20 << 30
CHUNK = 256 << 10
FOLDERS = ("sessions", "archived_sessions")
PACKS = (".pack.json", ".pack.json.gz", ".annual.json.gz")
TARS = (".tar", ".tgz", ".tar.gz")
PORTABLE = (*PACKS, ".tar.gz", ".tgz", ".zip")
SUMMARY = "summary.pack.json"


class ArchiveError(ValueError):
    """An unsupported source, corrupt archive or unsafe member."""


def wrap_summary(name, payload):
    """Encode only the supplied summary bytes. Never walk or archive a directory."""
    if name.endswith(".pack.json"):
        return payload
    out = io.BytesIO()
    if name.endswith(".zip"):
        # ZIP dates start in 1980. Set a constant date and platform on every host.
        member = zipfile.ZipInfo(SUMMARY, (1980, 1, 1, 0, 0, 0))
        member.create_system = 3
        member.external_attr = (stat.S_IFREG | 0o600) << 16
        with zipfile.ZipFile(out, "w") as archive:
            archive.writestr(member, payload, zipfile.ZIP_DEFLATED, compresslevel=6)
    else:
        # GzipFile would otherwise copy a filesystem name and the current time.
        with gzip.GzipFile(
            filename="", mode="wb", fileobj=out, mtime=0, compresslevel=6
        ) as stream:
            if name.endswith((".tar.gz", ".tgz")):
                item = tarfile.TarInfo(SUMMARY)
                item.mode = 0o600
                item.size = len(payload)
                item.uid = item.gid = item.mtime = 0
                with tarfile.open(
                    fileobj=stream, mode="w|", format=tarfile.USTAR_FORMAT
                ) as archive:
                    archive.addfile(item, io.BytesIO(payload))
            else:
                stream.write(payload)
    return out.getvalue()


def _rollout(name):
    return name.startswith("rollout-") and name.endswith((".jsonl", ".jsonl.zst"))


def _hidden(name):
    return name == "__MACOSX" or (name.startswith(".") and name not in (".codex", ".dsh"))


def _dsh_generation(latest, directory, path):
    """Group generations by their original directory, even in an unpacked archive."""
    version = int(DSH_LOG.fullmatch(path.name)[1] or 0)
    if directory not in latest or latest[directory][0] < version:
        latest[directory] = version, path


def _local_sources(path):
    if not path.is_dir():
        if path.is_file() and (_rollout(path.name) or DSH_LOG.fullmatch(path.name) or path.name.endswith(PACKS)):
            return [path]
        raise ArchiveError(
            "请提供会话目录、rollout 日志、精简包或 ZIP、TAR、7z 压缩包。"
        )

    found, dsh = [], {}
    for root, dirs, files in os.walk(path, followlinks=False):
        root = Path(root)
        dirs[:] = sorted(
            d for d in dirs if not _hidden(d) and not (root / d).is_symlink()
        )
        # Hand a home to the scanner once, never follow a linked sibling.
        if any(folder in dirs for folder in FOLDERS):
            if any((root / folder).is_symlink() for folder in FOLDERS):
                raise ArchiveError("会话目录中含有符号链接，请直接提供真实目录。")
            found.append(root)
            dirs.clear()
        for name in sorted(files):
            f = root / name
            if DSH_LOG.fullmatch(name) and not f.is_symlink() and f.is_file():
                _dsh_generation(dsh, root, f)
            if (
                (_rollout(name) or name.endswith(PACKS))
                and not _hidden(name)
                and not f.is_symlink()
                and f.is_file()
            ):
                found.append(f)
    return found + [f for _, f in dsh.values()]


def _parts(name):
    # Accept common './' prefixes and DOS separators, but no drives, streams
    # or parent traversal. Ignore normalized empty directory components.
    name = name.replace("\\", "/")
    parts = tuple(p for p in name.split("/") if p not in ("", "."))
    if (
        len(name) > 4096
        or len(parts) > 64
        or name.startswith("/")
        or ":" in name
        or ".." in parts
        or (
            os.name == "nt"
            and any(
                p.split(".", 1)[0].rstrip().upper()
                in {"CON", "AUX", "PRN", "NUL", "CONIN$", "CONOUT$"}
                or p.upper().startswith(("COM", "LPT"))
                and p[3:4].isdigit()
                for p in parts
            )
        )
        or any(ord(c) < 32 for c in name)
    ):
        raise ArchiveError("压缩包中有不安全的路径。")
    return parts


def _zip(path):
    with zipfile.ZipFile(path) as z:
        for item in z.infolist():
            kind = stat.S_IFMT(item.external_attr >> 16)
            if kind not in (0, stat.S_IFDIR, stat.S_IFREG) or item.flag_bits & 1:
                raise ArchiveError("ZIP 含链接、特殊文件或加密条目。")
            if item.is_dir() or kind == stat.S_IFDIR:
                yield item.orig_filename, None, None
                continue
            with z.open(item) as stream:
                yield item.orig_filename, item.file_size, stream.read


def _tar(path):
    # Stream tarballs instead of uncompressing the tar to disk.
    with tarfile.open(
        path, "r|gz" if path.name.lower().endswith((".tgz", ".gz")) else "r|"
    ) as tar:
        for item in tar:
            if item.isdir():
                yield item.name, None, None
            elif item.isreg() and not item.issparse():
                with tar.extractfile(item) as stream:
                    yield item.name, item.size, stream.read
            else:
                raise ArchiveError("TAR 含链接、稀疏文件或特殊文件。")


def _seven(path):
    # Use the read-only libarchive interface. Never call archive_read_extract
    # or launch a command-line extractor on untrusted member names.
    dependency = "读取 7z 需要系统 libarchive（macOS 自带），也可以改用 ZIP。"
    try:
        library = ctypes.util.find_library("archive")
        if not library:
            raise ArchiveError(dependency)
        lib = ct.CDLL(library)

        def bind(symbol, result, *args):
            f = getattr(lib, "archive_" + symbol)
            f.argtypes, f.restype = args, result
            return f

        ptr, integer, string = ct.c_void_p, ct.c_int, ct.c_char_p
        new = bind("read_new", ptr)
        free = bind("read_free", integer, ptr)
        seven = bind("read_support_format_7zip", integer, ptr)
        start = bind("read_open_filename", integer, ptr, string, ct.c_size_t)
        header = bind("read_next_header", integer, ptr, ct.POINTER(ptr))
        data = bind("read_data", ct.c_ssize_t, ptr, ptr, ct.c_size_t)
        pathname = bind("entry_pathname", string, ptr)
        size = bind("entry_size", ct.c_int64, ptr)
        kind = bind("entry_filetype", ct.c_uint, ptr)
        link = bind("entry_hardlink", string, ptr)
        encrypted = bind("entry_is_encrypted", integer, ptr)
    except (AttributeError, OSError) as exc:
        raise ArchiveError(dependency) from exc

    reader, entry = new(), ptr()
    if not reader:
        raise ArchiveError("无法初始化 7z 读取器。")
    corrupt = "无法读取 7z，请检查压缩包是否完整、未加密。"
    try:
        if seven(reader) != 0 or start(reader, os.fsencode(path), CHUNK) != 0:
            raise ArchiveError(corrupt)
        buf = ct.create_string_buffer(CHUNK)

        def read(n):
            count = data(reader, buf, min(n, CHUNK))
            if count < 0:
                raise ArchiveError(corrupt)
            return buf[:count]

        while True:
            status = header(reader, ct.byref(entry))
            if status == 1:  # ARCHIVE_EOF
                break
            if status != 0 or not entry or not pathname(entry):
                raise ArchiveError(corrupt)
            if (
                kind(entry) not in (stat.S_IFREG, stat.S_IFDIR)
                or link(entry) is not None
                or encrypted(entry)
            ):
                raise ArchiveError("7z 含链接、特殊文件或加密条目。")
            name = os.fsdecode(pathname(entry))
            yield name, None if kind(entry) == stat.S_IFDIR else size(entry), read
    finally:
        free(reader)


def _unpack(path, temp):
    if path.stat().st_size > MAX_TOTAL_BYTES:
        raise ArchiveError("压缩包超过容量上限，请按设备或月份拆分。")
    name = path.name.lower()
    reader = _zip if name.endswith(".zip") else _seven if name.endswith(".7z") else _tar
    total, seen, homes, result = 0, set(), {}, []
    dsh = {}
    with contextlib.closing(reader(path)) as members:
        for ordinal, (raw, size, read) in enumerate(members):
            if ordinal >= MAX_ENTRIES:
                raise ArchiveError("压缩包内条目过多，请拆分。")
            parts = _parts(raw)
            if size is None:
                continue
            total += size
            if size < 0 or size > MAX_MEMBER_BYTES or total > MAX_TOTAL_BYTES:
                raise ArchiveError("解压大小超过上限，请按设备或月份拆分。")
            if not parts or any(_hidden(p) for p in parts):
                continue
            filename = parts[-1]
            if not (_rollout(filename) or DSH_LOG.fullmatch(filename) or filename.endswith(PACKS)):
                continue
            key = unicodedata.normalize("NFC", "/".join(parts)).casefold()
            if key in seen:
                raise ArchiveError("压缩包内有重名的会话或精简包。")
            seen.add(key)
            # Isolate each file in a numbered directory, so even names that
            # alias on a particular filesystem cannot collide or overwrite.
            if DSH_LOG.fullmatch(filename):
                target = temp / "dsh" / str(ordinal) / filename
                _dsh_generation(dsh, parts[:-1], target)
            elif _rollout(filename):
                prefix, folder = (), "sessions"
                for i, component in enumerate(parts[:-1]):
                    if component in FOLDERS:
                        prefix, folder = parts[:i], component
                        break
                if prefix not in homes:
                    homes[prefix] = temp / f"home-{len(homes)}"
                    result.append(homes[prefix])
                target = homes[prefix] / folder / str(ordinal) / filename
            else:
                target = temp / "packs" / str(ordinal) / filename
                result.append(target)
            target.parent.mkdir(parents=True)
            with target.open("xb") as output:
                remaining = size
                while chunk := read(min(CHUNK, remaining + 1)):
                    remaining -= len(chunk)
                    if remaining < 0:
                        raise ArchiveError("解压内容超过声明大小。")
                    output.write(chunk)
                if remaining:
                    raise ArchiveError("解压内容不完整。")
    return result + [f for _, f in dsh.values()]


@contextlib.contextmanager
def open_sources(path):
    """Yield local homes, loose rollouts or packs, valid until context exit."""
    path = Path(path).expanduser()
    if path.is_symlink():
        raise ArchiveError("请直接选择真实的目录或文件，不能使用符号链接。")
    with contextlib.ExitStack() as stack:
        try:
            if path.is_file() and path.name.lower().endswith((".zip", ".7z", *TARS)):
                temp = Path(stack.enter_context(tempfile.TemporaryDirectory()))
                sources = _unpack(path, temp)
            else:
                sources = _local_sources(path)
        except ArchiveError:
            raise
        except (
            OSError,
            ValueError,
            EOFError,
            RuntimeError,
            zipfile.BadZipFile,
            zlib.error,
            tarfile.TarError,
        ) as exc:
            raise ArchiveError(
                "无法读取来源，请检查文件格式、权限和可用空间。"
            ) from exc
        if not sources:
            raise ArchiveError("未找到会话日志或精简包。")
        yield sources

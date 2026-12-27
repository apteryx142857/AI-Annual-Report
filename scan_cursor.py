"""Collect Cursor activity from its local SQLite state, as a privacy-reduced pack.

Cursor keeps chats and agent runs in ``globalStorage/state.vscdb``. Each message
("bubble") is a JSON row keyed ``bubbleId:<composerId>:<bubbleId>``. Only the
structural fields are read here: bubble type, timestamps, model name, token
counters and flags. The message text is never extracted.
"""

import datetime as dt
import json
import os
import shutil
import sqlite3
import sys
import tempfile
from pathlib import Path
from urllib.parse import quote, unquote, urlparse

from scan import UNKNOWN, digest, display_name, model_name, new_row, number, record, string, timestamp

USER, ASSISTANT = 1, 2
# Routing modes are not models. Messages sent with them stay unattributed
# unless the bubble itself records the model that answered.
ROUTERS = ("default", "auto")


def default_home():
    if sys.platform == "darwin":
        return Path("~/Library/Application Support/Cursor/User").expanduser()
    if os.name == "nt":
        return Path(os.environ.get("APPDATA") or "~/AppData/Roaming").expanduser() / "Cursor" / "User"
    config = os.environ.get("XDG_CONFIG_HOME") or "~/.config"
    return Path(config).expanduser() / "Cursor" / "User"


def locate(home):
    """Accept the User folder, its globalStorage folder or the database itself."""
    home = Path(home)
    if home.is_symlink():
        return None, None
    if home.is_file():
        user = home.parent.parent if home.parent.name == "globalStorage" else None
        return home, user
    for user in (home, home / "User", home.parent):
        db = user / "globalStorage" / "state.vscdb"
        if db.is_file() and not db.is_symlink():
            return db, user
    return None, None


class Database:
    """Open read-only. When the live database is locked, read a private copy."""

    def __init__(self, path):
        self.path, self.copy, self.con = Path(path), None, None

    def __enter__(self):
        try:
            self.con = self._open(self.path)
            self.con.execute("select count(*) from sqlite_master").fetchone()
        except sqlite3.Error:
            if self.con:
                self.con.close()
            self.copy = tempfile.mkdtemp(prefix="cursor-state-")
            for suffix in ("", "-wal", "-shm"):
                source = Path(str(self.path) + suffix)
                if source.is_file() and not source.is_symlink():
                    shutil.copyfile(source, Path(self.copy) / ("state.vscdb" + suffix))
            self.con = self._open(Path(self.copy) / "state.vscdb")
        return self.con

    @staticmethod
    def _open(path):
        return sqlite3.connect(f"file:{quote(str(path.resolve()))}?mode=ro", uri=True)

    def __exit__(self, *exc):
        if self.con:
            self.con.close()
        if self.copy:
            shutil.rmtree(self.copy, ignore_errors=True)


def rows(con, prefix):
    """Iterate one key family. The range query uses the table's unique index."""
    try:
        cursor = con.execute(
            "select key, value from cursorDiskKV where key >= ? and key < ?",
            (prefix + ":", prefix + ";"),
        )
        for key, value in cursor:
            try:
                data = json.loads(value)
            except (TypeError, ValueError, RecursionError):
                yield key, None
                continue
            yield key, data
    except sqlite3.Error:
        return


def folder(uri):
    """Convert a VS Code folder URI to a local path without touching the disk."""
    uri = string(uri)
    if not uri:
        return ""
    parsed = urlparse(uri)
    if parsed.scheme in ("", "file"):
        return unquote(parsed.path)
    # Remote folders (ssh, wsl, dev containers) keep their remote path.
    return unquote(parsed.path) or uri


def workspace_folders(user):
    """Map workspace storage IDs to their folder paths."""
    folders = {}
    root = user / "workspaceStorage" if user else None
    if not root or not root.is_dir() or root.is_symlink():
        return folders
    for entry in root.iterdir():
        meta = entry / "workspace.json"
        if entry.is_symlink() or not meta.is_file() or meta.is_symlink():
            continue
        try:
            info = json.loads(meta.read_bytes())
        except (OSError, ValueError):
            continue
        if not isinstance(info, dict):
            continue
        path = folder(info.get("folder"))
        if not path and info.get("workspace"):
            # A multi-root workspace file. Its folder is the best stable label.
            path = str(Path(folder(info["workspace"])).with_suffix(""))
        if path:
            folders[entry.name] = path
    return folders


def headers(con):
    """The newer header table lists every composer, its workspace and subagent flag."""
    found = {}
    try:
        for cid, workspace, subagent in con.execute(
            "select composerId, workspaceId, isSubagent from composerHeaders"
        ):
            found[cid] = (string(workspace), bool(subagent))
    except sqlite3.Error:
        pass
    return found


def model_of(*names):
    for name in names:
        name = model_name(name)
        if name and not name.lower().startswith(ROUTERS):
            return name
    return UNKNOWN


def bubble_time(bubble, zone):
    when = timestamp(bubble.get("createdAt"), zone)
    if when:
        return when
    timing = bubble.get("timingInfo")
    if isinstance(timing, dict):
        return timestamp(timing.get("clientStartTime") or timing.get("clientRpcSendTime"), zone)
    return None


def skipped(bubble):
    return bool(
        bubble.get("isSimulatedMsg")
        or bubble.get("isPlaceholder")
        or bubble.get("isOptimistic")
        or bubble.get("isCapabilityIteration")
    )


def tokens(bubble):
    count = bubble.get("tokenCount")
    if not isinstance(count, dict):
        return None
    values = [count.get("inputTokens", 0), count.get("outputTokens", 0)]
    if not all(map(number, values)) or not sum(values):
        return None
    return values


def collect(
    home: Path,
    device: str,
    year: int,
    offset: float,
    show_names: bool = False,
    session_names: bool = False,
) -> dict:
    zone = dt.timezone(dt.timedelta(hours=offset))
    pack = {"product": "Cursor", "device": device, "year": year, "offset": offset, "rows": []}
    db, user = locate(home)
    if not db:
        return pack
    folders = workspace_folders(user)
    with Database(db) as con:
        listed = headers(con)
        composers = {}
        for key, data in rows(con, "composerData"):
            cid = key.partition(":")[2]
            if not isinstance(data, dict) or not cid:
                continue
            composers[cid] = data
        bubbles = {}
        bad = {}
        for key, data in rows(con, "bubbleId"):
            _, cid, bid = (key.split(":", 2) + ["", ""])[:3]
            if not isinstance(data, dict):
                bad[cid] = bad.get(cid, 0) + 1
                continue
            bubbles.setdefault(cid, []).append((bid, data))
        # Very old releases stored the conversation inline.
        for cid, data in composers.items():
            inline = data.get("conversation")
            if cid not in bubbles and isinstance(inline, list):
                bubbles[cid] = [
                    (string(b.get("bubbleId")) or str(i), b) for i, b in enumerate(inline) if isinstance(b, dict)
                ]

    result = []
    for cid, items in bubbles.items():
        data = composers.get(cid, {})
        workspace, subagent = listed.get(cid, ("", False))
        if (
            subagent
            or data.get("subagentInfo")
            or data.get("isBestOfNSubcomposer")
        ):
            continue
        ident = data.get("workspaceIdentifier")
        uri = ident.get("uri") if isinstance(ident, dict) else None
        path = ""
        if isinstance(uri, dict):
            path = string(uri.get("fsPath")) or string(uri.get("path"))
        if not path:
            space = workspace or (string(ident.get("id")) if isinstance(ident, dict) else "")
            path = folders.get(space, "")
        row = new_row("cursor:" + cid, path, show_names)
        if session_names and (title := display_name(data.get("name"), path)):
            row["title"] = title[:80]
        fallback = (data.get("modelConfig") or {}).get("modelName") if isinstance(data.get("modelConfig"), dict) else None
        timeline = []
        for bid, bubble in items:
            kind = bubble.get("type")
            if kind not in (USER, ASSISTANT) or skipped(bubble):
                continue
            when = bubble_time(bubble, zone)
            if not when:
                row["bad"] += 1
                continue
            timeline.append((when, 0 if kind == USER else 1, bid, bubble))
        timeline.sort(key=lambda item: (item[0], item[1]))
        turn = None
        for when, assistant, bid, bubble in timeline:
            if not assistant:
                turn = f"cursor:{cid}:{bid}"
                if when.year == year:
                    info = bubble.get("modelInfo")
                    model = model_of(info.get("modelName") if isinstance(info, dict) else None, fallback)
                    record(row, when, model, turn, turn + ":user")
                continue
            counts = tokens(bubble)
            if not counts or when.year != year:
                continue
            # Charge the usage date. A reply before any prompt has its own key.
            key = digest(turn or f"cursor:{cid}:reply:{bid}")
            day = row["days"].setdefault(key, {}).setdefault(when.strftime("%m%d"), [0, 0, 0])
            day[0] += counts[0]
            day[2] += counts[1]
        row["bad"] += bad.get(cid, 0)
        if row["msgs"] or row["days"]:
            result.append(row)
    pack["rows"] = result
    return pack

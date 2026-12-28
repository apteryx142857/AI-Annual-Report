"""Read DeepSeek Harness sessions locally, without running dsh or its plugins."""

import datetime as dt
import json
import os
import re
import sys
from collections import Counter
from contextlib import closing
from pathlib import Path

from scan import (
    UNKNOWN,
    digest,
    display_name,
    model_name,
    new_row,
    number,
    open_rollout,
    record,
    string,
    timestamp,
    zstd_module,
)

PRODUCT = "DeepSeek Harness"
LOG = re.compile(r"session(?:\.v([1-9][0-9]*))?\.jsonl(?:\.zstd|\.zst)?")


def default_home():
    home = Path(os.environ.get("DSH_HOME") or "~/.dsh").expanduser()
    # Never search configuration, plugin or other directories by default.
    return home / "sessions"


def _object(value):
    return value if isinstance(value, dict) else {}


def _logs(root):
    """A migration leaves older generations beside the current session."""
    if root.is_file():
        if LOG.fullmatch(root.name):
            yield root
        return
    for directory, folders, names in os.walk(root, followlinks=False):
        folders[:] = sorted(d for d in folders if not d.startswith("."))
        candidates = []
        for name in names:
            match = LOG.fullmatch(name)
            path = Path(directory) / name
            if match and not path.is_symlink() and path.is_file():
                candidates.append((int(match[1] or 0), path.stat().st_mtime_ns, path))
        if candidates:
            yield max(candidates)[2]


def _json_rows(path):
    errors = (EOFError, OSError)
    if path.suffix in (".zstd", ".zst"):
        errors += (zstd_module().ZstdError,)
    try:
        with open_rollout(path) as stream:
            for line in stream:
                try:
                    yield _object(json.loads(line))
                except (ValueError, RecursionError):
                    yield {}
    except errors:
        print(
            "DSH 日志读取中断，只保留已解析记录。请检查文件权限及压缩格式。",
            file=sys.stderr,
        )


def sessions(home):
    """Yield a header and a single-pass event iterator, preferring migrated DBs."""
    if (
        home.is_symlink()
        or (home.name == "sessions" and home.parent.is_symlink())
        or not home.exists()
    ):
        return
    root = home / "sessions" if (home / "sessions").is_dir() else home
    if root.is_symlink():
        return
    migrated = set()
    if root.is_dir() and (root / ".segments").is_dir():
        from dsh_sqlite import sessions as database_sessions

        for header, events in database_sessions(root):
            migrated.add(header["id"])
            yield header, events
    for path in _logs(root):
        with closing(_json_rows(path)) as events:
            header = next(events, {})
            if (
                header.get("type") == "session"
                and string(header.get("id")) not in migrated
            ):
                yield header, events


def main_session(header):
    # Ordinary forks and rewinds can also carry parentSession.
    return (
        string(header.get("id"))
        and header.get("origin") != "subagent"
        and not header.get("delegationDepth")
    )


def own_events(header, events):
    """Skip copied history. Each tagged boundary supersedes earlier fork cuts."""
    cut = header.get("inheritedEventCount", header.get("seedLength", 0))
    if not number(cut):
        return
    waiting = header.get("isSeeded") and not cut
    for index, event in enumerate(events):
        seq = event.get("seq", index)
        if not number(seq) or seq < cut:
            continue
        kind = event.get("type")
        data = _object(event.get("data"))
        if kind == "session/end-seed" and data.get("inherited") is True:
            waiting = False
            yield None  # Reset a partially accumulated prefix of a nested fork.
        elif not waiting:
            if kind == "steering/message":
                kind, data = "user/message", _object(data.get("message")) or data
            if kind == "user/message" and not string(data.get("id")):
                # v0 -> v1 assigned this ID before later migrations renumbered rows.
                data = dict(data, id=f"legacy-message:{header['id']}:{seq}")
            if (
                kind == "assistant/message"
                and "message" not in data
                and "content" in data
            ):
                data = dict(
                    data,
                    message={
                        "source": data.get("provenance"),
                        "content": data["content"],
                    },
                )
            yield seq, event.get("time"), kind, data


def human(data):
    # Tool output, reminders, model switches and compaction also use user/message.
    return _object(data.get("source")).get("kind") == "user"


def _usage(kind, data):
    """Last sample per attempt. v0/1 emitted separate assistant/chunk rows."""
    if kind == "assistant/chunk":
        chunks = [_object(data.get("chunk"))]
    elif kind == "assistant/attempt" or not data.get("usage"):
        stream = data.get("stream")
        chunks = (
            [_object(_object(c).get("chunk")) for c in stream]
            if isinstance(stream, list)
            else []
        )
    else:
        chunks = []
    usage = _object(data.get("usage")) or next(
        (_object(c.get("usage")) for c in reversed(chunks) if c.get("type") == "usage"),
        {},
    )
    raw, read, write, out = (
        usage.get("inputTokens"),
        usage.get("cacheReadTokens", 0),
        usage.get("cacheWriteTokens", 0),
        usage.get("outputTokens"),
    )
    if not all(number(n) for n in (raw, read, write, out)):
        return None, False
    # DSH's inputTokens excludes both cache buckets. Reasoning is part of output.
    closed = kind == "assistant/attempt" and any(
        c.get("type") == "finish" for c in chunks
    )
    return [raw + read + write, read, out], closed


def _scan(header, events, year, zone, show_names, session_names):
    sid = "dsh:" + header["id"]
    cwd = string(header.get("cwd"))
    row = new_row(sid, cwd, show_names)
    row["usageModels"] = {}
    selected = UNKNOWN
    pending = []
    seen = set()
    attempts = Counter()
    slot = None
    for event in own_events(header, events):
        if event is None:
            row = new_row(sid, cwd, show_names)
            row["usageModels"] = {}
            pending.clear()
            seen.clear()
            attempts.clear()
            selected, slot = UNKNOWN, None
            continue
        seq, stamp, kind, data = event
        if not kind:
            row["bad"] += 1
        if kind == "session/title" and session_names:
            row["title"] = display_name(data.get("title"), cwd)[:80]
        if kind == "request/header":
            config = _object(_object(data.get("header")).get("config"))
            selected = model_name(config.get("model")) or selected
        elif kind in ("model/selection", "request/context"):
            selected = model_name(data.get("model")) or selected
        elif kind in ("turn/start", "turn/end"):
            pending.clear()
            slot = None
        elif kind == "llm/retry-started":
            slot = None
        elif kind == "user/message" and human(data):
            when = timestamp(stamp, zone)
            uid = string(data.get("id")) or str(seq)
            if when and when.year == year and uid not in seen:
                seen.add(uid)
                key = f"{sid}:user:{uid}"
                record(row, when, selected, key, key)
                pending.append(row["msgs"][-1])
        elif kind in ("assistant/message", "assistant/attempt", "assistant/chunk"):
            source = _object(_object(data.get("message")).get("source"))
            selected = model_name(source.get("model")) or selected
            if kind == "assistant/message":
                for message in pending:
                    message[1] = selected
                pending.clear()
            counts, closed = _usage(kind, data)
            if counts is None:
                continue
            # A provisional stream sample and its final settlement describe the
            # same step. Keep its key stable across device snapshots and retries.
            step = (data.get("turn"), data.get("step"))
            if not all(map(number, step)):
                slot = step, digest(f"{sid}:usage:seq:{seq}")
            elif slot is None or slot[0] != step:
                # Format upgrades collapse stream rows and renumber seq. The
                # logical turn, step and attempt survive on both devices.
                attempts[step] += 1
                slot = step, digest(f"{sid}:usage:{step[0]}:{step[1]}:{attempts[step]}")
            key = slot[1]
            if closed:
                slot = None
            when = timestamp(stamp, zone)
            if when and when.year == year:
                row["days"][key] = {when.strftime("%m%d"): counts}
                row["usageModels"][key] = selected
            else:
                row["days"].pop(key, None)
                row["usageModels"].pop(key, None)
    return row


def collect(home, device, year, offset, show_names=False, session_names=False):
    zone = dt.timezone(dt.timedelta(hours=offset))
    rows = []
    for header, events in sessions(Path(home)):
        if main_session(header):
            row = _scan(header, events, year, zone, show_names, session_names)
            if row["msgs"] or row["days"]:
                rows.append(row)
    return {
        "product": PRODUCT,
        "device": device,
        "year": year,
        "offset": offset,
        "rows": rows,
    }

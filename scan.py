"""Read local Codex rollouts and return a privacy-reduced, JSON-ready pack."""

import datetime as dt
import hashlib
import io
import json
import os
import re
from pathlib import Path

TOKENS = ("input_tokens", "cached_input_tokens", "output_tokens")
UNKNOWN = "未知"


def digest(s):
    return hashlib.sha256(s.encode("utf-8", "replace")).hexdigest()[:24]


def string(value):
    return value.strip() if isinstance(value, str) else ""


def number(value):
    return type(value) is int and value >= 0


def model_name(value):
    # Only export model identifiers, never a provider URL or a file path.
    value = string(value)
    return (
        value
        if re.fullmatch(r"[\w][\w.-]*(?:/[\w][\w.-]*)?(?::[\w.-]+)?", value)
        else ""
    )


def timestamp(value, zone):
    """Accept ISO 8601 and Unix seconds/milliseconds. Never use the host time zone."""
    try:
        if isinstance(value, str) and not value.isdecimal():
            date = dt.datetime.fromisoformat(value)
            if date.tzinfo is None:
                date = date.replace(tzinfo=dt.UTC)
            return date.astimezone(zone)
        if type(value) in (int, float, str):
            stamp = float(value)
            if abs(stamp) >= 10**11:
                stamp /= 1000
            return dt.datetime.fromtimestamp(stamp, zone)
    except (ValueError, OverflowError, OSError):
        pass
    return None


def display_name(value, path=""):
    """Keep explicit labels only. Suppress paths, email and known account names."""
    if not isinstance(value, str) or not value.isprintable():
        return ""
    label = value.strip()
    if label in ("", ".", "..", "~") or re.search(r"[/\\@]", label):
        return ""
    accounts = [os.environ.get(k) for k in ("USER", "USERNAME")]
    for home in (path, os.environ.get("HOME", ""), os.environ.get("USERPROFILE", "")):
        found = re.match(
            r"^(?:[a-z]:)?[/\\](?:users|home)[/\\]([^/\\]+)", home, re.IGNORECASE
        )
        if found:
            accounts.append(found.group(1))
    for account in accounts:
        if account and re.search(
            r"(?<!\w)" + re.escape(account) + r"(?!\w)", label, re.IGNORECASE
        ):
            return ""
    return label


def new_row(identifier, path, show_names):
    uid = digest(identifier)
    cwd = digest(path)
    name = ""
    if show_names:
        leaf = re.split(r"[\\/]", path.rstrip("/\\"))[-1]
        name = display_name(leaf, path)[:40]
    if not name:
        name = "工作区 " + cwd[:5]
    return {
        "id": uid,
        "prefix": uid[:14],
        "cwd": cwd,
        "name": name,
        "msgs": [],
        "days": {},
        "dropped": 0,
        "bad": 0,
    }


def record(row, when, model, turn, item, text=None):
    """Record event metadata. The legacy text argument is intentionally ignored."""
    row["msgs"].append([when.strftime("%m%d%H"), model, digest(turn), digest(item)])
    if when.hour == 23 or when.hour < 7:
        # 23:00 sorts before 00:00, then use the most recent date to break ties.
        stamp = when.strftime("%m%d%H%M")
        old = row.get("late")

        def order(s):
            return ((int(s[4:6]) + 1) % 24, s[6:], s[:4])

        if not old or order(stamp) > order(old[0]):
            row["late"] = [stamp, ""]


def rollouts(home):
    """Accept a single file, a CODEX_HOME, or a directory of rollout segments."""
    if home.is_symlink():
        return []
    if home.is_file():
        return [home] if home.name.endswith((".jsonl", ".jsonl.zst")) else []
    folders = [home / name for name in ("sessions", "archived_sessions")]
    roots = [folder for folder in folders if folder.is_dir()] or [home]
    files = {}
    for root in roots:
        if root.is_symlink():
            continue
        for f in root.rglob("rollout-*.jsonl*"):
            if (
                f.is_symlink()
                or not f.name.endswith((".jsonl", ".jsonl.zst"))
                or not f.is_file()
            ):
                continue
            key = f.name.removesuffix(".zst")
            if key not in files or f.stat().st_mtime_ns > files[key].stat().st_mtime_ns:
                files[key] = f
    return sorted(files.values())


def zstd_module():
    try:
        from compression import zstd
    except ImportError:
        try:
            import zstandard as zstd
        except ImportError:
            raise RuntimeError(
                "发现 Zstandard 压缩日志，请安装 zstandard 或使用 Python 3.14 及以上版本。"
            ) from None
    return zstd


def open_rollout(path):
    if path.suffix in (".zst", ".zstd"):
        # The third-party zstandard stream supports readinto but not iteration.
        return io.BufferedReader(zstd_module().open(path, "rb"))
    return path.open("rb")


def records(path):
    if path.is_file() and not path.is_symlink():
        with path.open("rb") as stream:
            for line in stream:
                try:
                    row = json.loads(line)
                except (ValueError, RecursionError):
                    continue
                if isinstance(row, dict):
                    yield row


def session_titles(home):
    """The optional Codex index contains explicit titles, one update per line."""
    titles = {}
    for event in records(home / "session_index.jsonl"):
        thread = string(event.get("id"))
        if thread and "thread_name" in event:
            titles[thread] = event["thread_name"]
    return titles


def automated(event):
    source = event.get("source")
    return (
        event.get("is_meta")
        or event.get("isMeta")
        or event.get("isSynthetic")
        or event.get("is_synthetic")
        or event.get("isAutomation")
        or event.get("is_automation")
        or source in ("heartbeat", "automation", "system")
        or (
            isinstance(source, dict)
            and ("heartbeat" in source or "automation" in source)
        )
        or event.get("promptSource") in ("heartbeat", "automation", "system")
    )


def scan(path, year, zone, show_names, titles=None):
    row = born = None
    turn, model, skip = "", UNKNOWN, False
    bad = prev = 0
    messages = {}
    used, modern, ignored = set(), set(), set()
    days = {}
    with open_rollout(path) as stream:
        for line in stream:
            try:
                event = json.loads(line)
            except (ValueError, RecursionError):
                bad += 1
                continue
            p = event.get("payload") if isinstance(event, dict) else None
            if not isinstance(p, dict):
                bad += 1
                continue
            kind = p.get("type", event.get("type"))
            if event.get("type") == "session_meta":
                if row is not None:
                    continue
                thread, source = string(p.get("id")), p.get("source")
                if (
                    not thread
                    or automated(event)
                    or automated(p)
                    or source in ("exec", "subagent")
                    or isinstance(source, dict)
                    and "subagent" in source
                    or p.get("thread_source")
                    in ("subagent", "agent_created_thread", "automation")
                ):
                    return None
                born = timestamp(p.get("timestamp"), zone)
                forked = bool(p.get("forked_from_id"))
                cwd = string(p.get("cwd"))
                row = new_row("codex:" + thread, cwd, show_names)
                if titles and (title := display_name(titles.get(thread), cwd)):
                    row["title"] = title[:80]
                continue
            if row is None:
                continue
            tid = string(p.get("turn_id"))
            if kind in ("turn_context", "task_started", "turn_started"):
                if tid and tid != turn:
                    model = UNKNOWN
                turn = tid or turn
                model = model_name(p.get("model")) or model
                if kind != "turn_context" and forked and born:
                    start = timestamp(p.get("started_at"), zone)
                    if not start and re.fullmatch(
                        r"[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-7[\da-fA-F-]{21}", turn
                    ):
                        start = timestamp(int(turn.replace("-", "")[:12], 16), zone)
                    skip = bool(
                        start and int(start.timestamp()) < int(born.timestamp())
                    )
                if automated(event) or automated(p):
                    ignored.add(turn or thread)
                continue
            key = tid or turn or thread
            item = p.get("item")
            if (
                kind == "item_completed"
                and isinstance(item, dict)
                and item.get("type") == "UserMessage"
            ):
                priority = 3
            elif kind == "user_message":
                priority, item = 2, p
            elif kind == "message" and p.get("role") == "user":
                priority, item = 1, p
            elif kind in ("token_count", "token_usage_record"):
                priority = 0
            else:
                continue
            if kind == "token_count":
                info = p.get("info")
                if not isinstance(info, dict):
                    continue
                # Advance before filtering. Repeated cumulative snapshots at the
                # year boundary must not charge the previous year's last response.
                total = info.get("total_token_usage")
                total = total.get("total_tokens") if isinstance(total, dict) else None
                if not number(total) or total == prev:
                    continue
                prev = total
            if skip:
                row["dropped"] += int(bool(priority))
                continue
            when = timestamp(event.get("timestamp"), zone)
            if not when:
                bad += 1
                continue
            if when.year != year or (born and when < born):
                continue
            if priority:
                if automated(event) or automated(item) or automated(p):
                    if priority > 1 and (tid or turn):
                        ignored.add(key)
                    continue
                # Prefer completed items over legacy echoes or raw API messages.
                rank, group = messages.setdefault(key, (priority, {}))
                if priority < rank:
                    continue
                if priority > rank:
                    group = {}
                    messages[key] = (priority, group)
                mid = string(item.get("id")) or when.isoformat()
                group.setdefault(mid, (when, model))
                continue
            if kind == "token_usage_record":
                response = string(p.get("response_id")) or when.isoformat()
                if response in used or p.get("thread_id", thread) != thread:
                    continue
                usage = p.get("usage")
            else:
                if key in modern:
                    continue
                usage = info.get("last_token_usage")
            if not isinstance(usage, dict):
                continue
            counts = [usage.get(field, 0) for field in TOKENS]
            if not all(map(number, counts)) or counts[1] > counts[0] or not sum(counts):
                bad += 1
                continue
            if kind == "token_usage_record":
                used.add(response)
                if key not in modern:
                    modern.add(key)
                    days[key] = {}
            day = days.setdefault(key, {}).setdefault(when.strftime("%m%d"), [0, 0, 0])
            for i, value in enumerate(counts):
                day[i] += value

    if row is None:
        return None
    for key, (_, group) in messages.items():
        if key in ignored:
            continue
        for mid, (when, model) in group.items():
            record(row, when, model, key, mid)
    row["days"] = {digest(k): v for k, v in days.items() if k not in ignored}
    row["bad"] = bad
    return row if row["msgs"] or row["days"] else None


def collect(
    home: Path,
    device: str,
    year: int,
    offset: float,
    show_names: bool = False,
    session_names: bool = False,
) -> dict:
    zone = dt.timezone(dt.timedelta(hours=offset))
    rows = []
    home = Path(home)
    titles = (
        session_titles(home)
        if session_names and home.is_dir() and not home.is_symlink()
        else None
    )
    for path in rollouts(home):
        row = scan(path, year, zone, show_names, titles)
        if row:
            rows.append(row)
    return {
        "product": "Codex",
        "device": device,
        "year": year,
        "offset": offset,
        "rows": rows,
    }

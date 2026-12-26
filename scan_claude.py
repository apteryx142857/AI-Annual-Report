"""Collect Claude Code activity from history, projects and optional statistics."""

import collections as C
import datetime as dt
import json
import sys
from bisect import bisect_left, bisect_right
from pathlib import Path

from scan import (
    UNKNOWN,
    automated,
    digest,
    display_name,
    model_name,
    new_row,
    number,
    record,
    records,
    string,
    timestamp,
)

USAGE = (
    "input_tokens",
    "cache_read_input_tokens",
    "cache_creation_input_tokens",
    "output_tokens",
)
CACHE = (
    "inputTokens",
    "cacheReadInputTokens",
    "cacheCreationInputTokens",
    "outputTokens",
)


def is_user_event(entry, message):
    """Inspect structural block types only. Tool results also carry the user role."""
    if automated(entry) or entry.get("isCompactSummary") or "toolUseResult" in entry:
        return False
    if not isinstance(message, dict):
        return True
    if automated(message):
        return False
    blocks = message.get("content")
    return not isinstance(blocks, list) or not any(
        isinstance(block, dict) and block.get("type") == "tool_result"
        for block in blocks
    )


def nearby(stamps, timestamp_ms, sid, matched):
    """Choose the nearest unclaimed history record within one second."""
    start = bisect_left(stamps, timestamp_ms - 1000)
    stop = bisect_right(stamps, timestamp_ms + 1000)
    return min(
        (s for s in stamps[start:stop] if (sid, s) not in matched),
        key=lambda s: (abs(s - timestamp_ms), s),
        default=None,
    )


def add(target, model, values):
    counts = target.setdefault(model, [0] * len(values))
    for i, n in enumerate(values):
        counts[i] += n


def empty_usage():
    return {
        "through": "",
        "annual": {},
        "months": [{} for _ in range(12)],
        "modelCache": [{} for _ in range(12)],
        "unallocatedCache": 0,
    }


def cached_usage(home, year):
    """Only use lifetime model totals if daily counters prove they belong to this year."""
    path = home / "stats-cache.json"
    usage = empty_usage()
    if not path.is_file() or path.is_symlink():
        return usage
    try:
        state = json.loads(path.read_bytes())
        through = dt.date.fromisoformat(state["lastComputedDate"])
        daily, seen = C.Counter(), set()
        if through.year != year:
            raise ValueError
        for row in state["dailyModelTokens"]:
            date = dt.date.fromisoformat(row["date"])
            if date.year != year or date > through or date in seen:
                raise ValueError
            seen.add(date)
            for model, n in row["tokensByModel"].items():
                if model.startswith("<"):
                    continue
                if not number(n) or not model_name(model):
                    raise ValueError
                if n:
                    add(usage["months"][date.month - 1], model, [n, 0, 0])
                    daily[model] += n
        for model, agg in state["modelUsage"].items():
            if model.startswith("<"):
                continue
            values = [agg.get(k, 0) for k in CACHE]
            if not all(map(number, values)) or not model_name(model):
                raise ValueError
            raw, read, write, out = values
            if not sum(values):
                continue
            if not daily[model] or raw + out != daily[model]:
                raise ValueError
            usage["annual"][model] = values
            usage["unallocatedCache"] += read + write
        if not daily or daily.keys() != usage["annual"].keys():
            raise ValueError
        usage["through"] = through.isoformat()
        return usage
    except (ValueError, TypeError, KeyError, AttributeError):
        print("Claude Code 缓存跨年或无法核对，仅统计保留的项目用量。", file=sys.stderr)
        return empty_usage()


def collect(
    home: Path,
    device: str,
    year: int,
    offset: float,
    show_names: bool = False,
    session_names: bool = False,
) -> dict:
    home = Path(home)
    zone = dt.timezone(dt.timedelta(hours=offset))
    pack = {
        "product": "Claude Code",
        "device": device,
        "year": year,
        "offset": offset,
        "rows": [],
        "usage": empty_usage(),
    }
    if not home.is_dir() or home.is_symlink():
        return pack
    history = C.defaultdict(set)
    history_ids = {}
    cwd, custom_titles, ai_titles = {}, {}, {}
    for event in records(home / "history.jsonl"):
        sid = string(event.get("sessionId"))
        date = timestamp(event.get("timestamp"), zone)
        if not sid or not date or date.year != year or automated(event):
            continue
        stamp = round(date.timestamp() * 1000)
        uid = string(event.get("uuid"))
        if uid:
            stamp = history_ids.setdefault((sid, uid), stamp)
        history[sid].add(stamp)
        if string(event.get("project")):
            cwd.setdefault(sid, string(event["project"]))

    models = C.defaultdict(set)
    existing = {sid: sorted(stamps) for sid, stamps in history.items()}
    responses = {}
    matched = set()
    observed = {}
    supplemented = 0
    projects = home / "projects"
    files = [] if projects.is_symlink() else sorted(projects.glob("*/*.jsonl"))
    for f in files:
        if f.parent.is_symlink() or f.parent.name == "subagents":
            continue
        ancestors = {}
        for row in records(f):
            if row.get("isSidechain") or row.get("isSynthetic"):
                continue
            sid = string(row.get("sessionId")) or f.stem
            kind = row.get("type")
            if session_names and kind in ("custom-title", "ai-title"):
                # Title updates need not have timestamps. A manual title wins.
                if kind == "custom-title":
                    custom_titles[sid] = row.get("customTitle", row.get("title"))
                else:
                    ai_titles[sid] = row.get("aiTitle", row.get("title"))
                continue
            date = timestamp(row.get("timestamp"), zone)
            if not date or date.year != year:
                continue
            key = ancestors.get((sid, string(row.get("parentUuid"))))
            uid = string(row.get("uuid"))
            msg = row.get("message")
            if kind == "user" and is_user_event(row, msg):
                ts = round(date.timestamp() * 1000)
                user_id = (sid, uid or ts)
                if user_id not in observed:
                    # Prefer a shared ID, otherwise use a one-to-one temporal match.
                    stamp = history_ids.get(user_id)
                    if stamp is None and sid in existing:
                        stamp = nearby(existing[sid], ts, sid, matched)
                    if (
                        stamp is None
                        and (
                            sid not in existing
                            or row.get("promptSource") in ("typed", "queued")
                        )
                        and ts not in history[sid]
                    ):
                        history[sid].add(ts)
                        supplemented += 1
                        stamp = ts
                    key = (sid, stamp) if stamp is not None else None
                    if key:
                        matched.add(key)
                        if string(row.get("cwd")):
                            cwd.setdefault(sid, string(row["cwd"]))
                    observed[user_id] = key
                key = observed[user_id]
            if uid:
                ancestors[sid, uid] = key
            if (
                kind != "assistant"
                or row.get("isApiErrorMessage")
                or not isinstance(msg, dict)
            ):
                continue
            model = model_name(msg.get("model"))
            mid = string(msg.get("id"))
            if not model or not mid or msg.get("isSynthetic"):
                continue
            if key:
                models[key].add(model)
            counters = msg.get("usage")
            if not isinstance(counters, dict):
                continue
            values = [counters.get(k, 0) for k in USAGE]
            complete = all(counters.get(k) is not None for k in USAGE[:3])
            if not all(map(number, values)) or not sum(values):
                continue
            # One cumulative snapshot per assistant message, not per content block.
            if mid not in responses or sum(values) > sum(responses[mid][-1]):
                responses[mid] = (sid, key, date, model, complete, values)

    rows = {}
    for sid, messages in history.items():
        if not messages:
            continue
        path = cwd.get(sid, "")
        row = rows[sid] = new_row("claude:" + sid, path, show_names)
        if session_names:
            title = display_name(custom_titles.get(sid, ai_titles.get(sid)), path)
            if title:
                row["title"] = title[:80]
        for stamp in sorted(messages):
            date = dt.datetime.fromtimestamp(stamp / 1000, zone)
            turn = f"claude:{sid}:{stamp}"
            labels = models[sid, stamp]
            model = next(iter(labels)) if len(labels) == 1 else UNKNOWN
            record(row, date, model, turn, turn + ":user")

    if not rows:
        return pack
    usage = cached_usage(home, year)
    detail = excluded = 0
    incomplete = set()
    for mid, (sid, key, date, model, complete, values) in responses.items():
        if sid not in rows:
            continue
        if date.date().isoformat() <= usage["through"]:
            excluded += 1
            continue
        raw, read, write, out = values
        month = date.month - 1
        add(usage["annual"], model, values)
        add(usage["months"][month], model, [raw + out, read, write])
        # Earlier monthly totals lack a separate input count. Never prorate them.
        if date.strftime("%Y-%m") > usage["through"][:7]:
            if complete:
                add(usage["modelCache"][month], model, [raw + read + write, read])
            else:
                incomplete.add((month, model))
        detail += 1
        turn = digest(f"claude:{sid}:{key[1]}" if key else "claude:reply:" + mid)
        days = rows[sid]["days"].setdefault(turn, {})
        add(days, date.strftime("%m%d"), [raw + read + write, read, out])
    for month, model in incomplete:
        usage["modelCache"][month].pop(model, None)
    usage.update(
        projectResponses=detail, skippedBeforeCutoff=excluded, supplemented=supplemented
    )
    pack.update(rows=list(rows.values()), usage=usage)
    return pack

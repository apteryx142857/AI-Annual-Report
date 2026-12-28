"""Optional local reader for an Agent explicitly authorized to see one conversation."""

import argparse
import collections
import datetime as dt
import json
import os
import re
import sys
from pathlib import Path

import scan_dsh
from scan import automated, digest, open_rollout, records, rollouts, string, timestamp

# These patterns are a best-effort safeguard, not a guarantee of anonymity.
EMBEDDED = re.compile(
    r"<(system[-_]reminder|environment_context|user_instructions|INSTRUCTIONS|"
    r"ide_opened_file|ide_selection|skills_instructions|local-command-stdout|"
    r"app-context|task-notification|tool_result|attachment)(?:\s[^>]*)?>"
    r".*?(?:</\1>|\Z)",
    re.IGNORECASE | re.DOTALL,
)
INTERNAL = re.compile(
    r"^(?:<?(?:heartbeat|automation)(?:\b|_)|\[HEARTBEAT\]|\[Request interrupted|"
    r"# (?:AGENTS|CLAUDE)\.md\b|This session is being continued from a previous conversation|"
    r"<(?:INSTRUCTIONS|system[-_]reminder|task-notification|environment_context|"
    r"permissions instructions|turn_aborted|subagent_notification|collaboration_mode|"
    r"user_instructions|teammate-message|ide_|command-|local-command|bash-|tool_|"
    r"app-context|skills_instructions)|/[\w:-]*(?:\s|$)|\$ |![a-zA-Z])",
    re.IGNORECASE,
)
SECRETS = re.compile(
    r"-----BEGIN [^\n-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^\n-]*PRIVATE KEY-----|\Z)|"
    r"\b(?:authorization|(?:set-)?cookie)\s*[:=][^\n]*|"
    r"\b(?:bearer|basic)[ \t]+[\w+/=.~-]+|"
    r"(?:\b[\w.-]{1,80}[_-])?(?:api[_-]?key|(?:access|refresh)[_-]?token|token|passwd|password|"
    r"secret(?:[_-]?(?:access[_-]?)?key)?|密钥|密码|令牌)[\"']?\s*[:=：]\s*"
    r"(?:\"[^\"\n]*\"|'[^'\n]*'|[^\s,;]+)|"
    r"(?:https?|ssh|postgres(?:ql)?|mysql|redis)://[^/\s@]+@|"
    r"(?:sk-|gh[pousr]_|github_pat_|xox[baprs]-|AIza|AKIA|ASIA|eyJ)[A-Za-z0-9_./+=-]{10,}|"
    r"(?<![\w+/=-])[\w+/=-]{128,}",
    re.IGNORECASE | re.ASCII,
)
TEXT_BLOCKS = ("text", "Text", "input_text", "output_text")
FILE_ID = re.compile(
    r"([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})\.jsonl(?:\.zst)?$",
    re.IGNORECASE,
)


def extract(content):
    """Only called for a selected thread, before pagination. Never stringify blocks."""
    if isinstance(content, str):
        texts = [content]
    elif isinstance(content, list):
        texts = [
            b.get("text")
            for b in content
            if isinstance(b, dict) and b.get("type", "text") in TEXT_BLOCKS
        ]
    else:
        return ""
    clean = (EMBEDDED.sub("", t) for t in texts if isinstance(t, str))
    text = "\n".join(t for t in clean if t.strip() and not INTERNAL.match(t.lstrip()))
    return SECRETS.sub("[已隐去]", text)


def codex_item(payload):
    # One visible message may have three representations. Prefer completed items.
    kind = payload.get("type")
    if kind == "item_completed" and isinstance(payload.get("item"), dict):
        item = payload["item"]
        role = {"UserMessage": "user", "AgentMessage": "assistant"}.get(
            string(item.get("type"))
        )
        return role, item, 3
    if kind in ("user_message", "agent_message"):
        return ("user" if kind == "user_message" else "assistant"), payload, 2
    if kind == "message" and payload.get("recipient") in (None, "all"):
        return payload.get("role"), payload, 1
    return None, None, 0


def codex_rows(stream):
    try:
        for line in stream:
            try:
                row = json.loads(line)
            except (ValueError, RecursionError):
                continue
            if isinstance(row, dict) and isinstance(row.get("payload"), dict):
                yield row
    except Exception as exc:
        # compression.zstd and the optional zstandard package define separate
        # exception classes. Do not print the decompressor's raw diagnostic.
        if type(exc).__name__ == "ZstdError":
            raise OSError from None
        raise


def codex(path, zone, selected):
    with open_rollout(path) as stream:
        rows = codex_rows(stream)
        first = next((r for r in rows if r.get("type") == "session_meta"), None)
        if not first:
            return
        meta = first["payload"]
        sid, source = string(meta.get("id")), meta.get("source")
        if (
            not sid
            or selected
            and digest("codex:" + sid)[:14] != selected
            or automated(meta)
            or automated(first)
            or source in ("exec", "subagent")
            or isinstance(source, dict)
            and "subagent" in source
            or meta.get("thread_source")
            in ("subagent", "agent_created_thread", "automation")
        ):
            return
        born = timestamp(meta.get("timestamp"), zone)
        turn, muted = "", set()
        automatic = False
        for row in rows:
            p = row["payload"]
            if row.get("type") == "session_meta":
                if p.get("id") != sid:
                    return
                continue
            kind = p.get("type", row.get("type"))
            tid = string(p.get("turn_id")) or turn
            if kind in ("turn_context", "task_started", "turn_started"):
                turn = tid
                start = timestamp(p.get("started_at"), zone)
                if (
                    automated(p)
                    or automated(row)
                    or (meta.get("forked_from_id") and born and start and start < born)
                ):
                    muted.add(turn)
                continue
            if row.get("type") not in ("response_item", "event_msg"):
                continue
            role, item, rank = codex_item(p)
            if role not in ("user", "assistant") or tid in muted:
                continue
            if any(
                item.get(k) in ("analysis", "reasoning", "thinking")
                for k in ("channel", "phase")
            ):
                continue
            marked = automated(row) or automated(p) or automated(item)
            if role == "user":
                automatic = marked
            if automatic or marked:
                if role == "user" and tid and rank > 1:
                    muted.add(tid)
                continue
            when = timestamp(row.get("timestamp"), zone)
            if when and (not born or when >= born):
                yield (
                    sid,
                    string(meta.get("cwd")),
                    when,
                    tid,
                    role,
                    rank,
                    string(item.get("id")),
                    item,
                )


def claude(path, zone, selected):
    muted = set()
    for row in records(path):
        sid = string(row.get("sessionId")) or path.stem
        if selected and digest("claude:" + sid)[:14] != selected:
            continue
        role, msg = row.get("type"), row.get("message")
        if (
            role not in ("user", "assistant")
            or not isinstance(msg, dict)
            or msg.get("role", role) != role
            or row.get("isSidechain")
            or row.get("isApiErrorMessage")
            or "toolUseResult" in row
        ):
            continue
        blocks = msg.get("content")
        if isinstance(blocks, list) and (
            not any(isinstance(b, dict) and b.get("type") == "text" for b in blocks)
            or role == "user"
            and any(
                isinstance(b, dict) and b.get("type") == "tool_result" for b in blocks
            )
        ):
            continue
        marked = automated(row) or automated(msg) or row.get("isCompactSummary")
        if role == "user":
            if marked:
                muted.add(sid)
            else:
                muted.discard(sid)
        if marked or sid in muted:
            continue
        when = timestamp(row.get("timestamp"), zone)
        if when:
            yield (
                sid,
                string(row.get("cwd")) or path.parent.name,
                when,
                "",
                role,
                1,
                string(row.get("uuid")),
                msg,
            )


def dsh(home, zone, selected):
    """Only retain visible text blocks for the explicitly selected conversation."""
    for header, stream in scan_dsh.sessions(home):
        if not scan_dsh.main_session(header):
            continue
        sid = header["id"]
        if selected and digest("dsh:" + sid)[:14] != selected:
            continue
        cwd = string(header.get("cwd"))
        # A later inherited boundary invalidates the entire preceding prefix.
        messages = []
        human_turn = False
        for event in scan_dsh.own_events(header, stream):
            if event is None:
                messages.clear()
                human_turn = False
                continue
            seq, stamp, kind, data = event
            if kind in ("turn/start", "turn/end"):
                human_turn = False
            if kind == "user/message" and scan_dsh.human(data):
                role, item = "user", data
                human_turn = False
            elif human_turn and kind == "assistant/message" and isinstance(data.get("message"), dict):
                role, item = "assistant", data["message"]
            else:
                continue
            when = timestamp(stamp, zone)
            content = item.get("content")
            if not when or not isinstance(content, list):
                continue
            blocks = [b for b in content if isinstance(b, dict) and b.get("type") == "text"]
            if not blocks:
                continue
            if role == "user":
                human_turn = True
            uid = string(item.get("id")) or str(seq)
            messages.append((sid, cwd, when, "", role, 1, uid,
                             {"content": blocks} if selected else {}))
        yield from messages


def sources(args):
    if args.only in (None, "codex"):
        home = args.codex_home.expanduser()
        if home.is_file() and not home.name.endswith((".jsonl", ".jsonl.zst")):
            raise ValueError("请指定原始 Codex 日志，精简包没有会话正文。")
        for path in rollouts(home):
            yield "codex", path, codex
    if args.only in (None, "claude"):
        home = args.claude_home.expanduser()
        if home.is_file():
            raise ValueError("请指定含 projects 的 Claude Code 原始数据目录。")
        projects = home / "projects"
        if not home.is_symlink() and not projects.is_symlink():
            for path in sorted(projects.glob("*/*.jsonl")):
                if not path.parent.is_symlink() and path.parent.name != "subagents":
                    yield "claude", path, claude
    # Keep pre-existing authorizations limited to Codex and Claude by default.
    if args.only == "dsh" or (not args.only and args.dsh_home):
        home = (args.dsh_home or scan_dsh.default_home()).expanduser()
        if home.is_file() and not scan_dsh.LOG.fullmatch(home.name):
            raise ValueError("请指定 DeepSeek Harness 原始会话，精简包没有正文。")
        yield "dsh", home, dsh


def collect(args):
    zone = dt.timezone(dt.timedelta(hours=args.offset))
    threads = {}
    files = list(sources(args))
    if args.read:
        # Standard logs include the thread UUID in their filename. Recheck the
        # actual ID inside the file. For renamed logs fall back to scanning IDs.
        files = [
            f
            for f in files
            if (m := FILE_ID.search(f[1].name))
            and digest(f[0] + ":" + m[1])[:14] == args.read
        ] or files
    for tool, path, reader in files:
        for sid, cwd, when, turn, role, rank, uid, item in reader(
            path, zone, args.read
        ):
            key = digest(tool + ":" + sid)[:14]
            if when.year != args.year:
                continue
            thread = threads.setdefault(
                key,
                {
                    "tool": tool,
                    "workspace": digest(cwd)[:8],
                    "events": [],
                    "ranks": {},
                    "seen": set(),
                },
            )
            if uid:
                if (turn, role, rank, uid) in thread["seen"]:
                    continue
                thread["seen"].add((turn, role, rank, uid))
            text = None
            if args.read:
                text = extract(
                    item.get("content", item.get("message", item.get("text")))
                )
            # Keep progress and final replies even if only one of them was
            # re-emitted in the newer event format within this turn.
            group = (turn, role, text if role == "assistant" else None)
            if turn:
                thread["ranks"][group] = max(rank, thread["ranks"].get(group, 0))
            thread["events"].append((when, group, rank, text))
    return threads


def events(thread):
    previous = None
    for when, group, rank, text in sorted(thread["events"], key=lambda m: m[0]):
        turn, role, _ = group
        if rank != thread["ranks"].get(group, rank):
            continue
        if (
            not turn
            and text
            and previous
            and (role, text) == previous[:2]
            and rank != previous[2]
        ):
            continue
        previous = (role, text, rank)
        yield when, role, text


def index(threads, year):
    groups = collections.defaultdict(list)
    for key, thread in threads.items():
        counts = collections.defaultdict(collections.Counter)
        for when, role, _ in events(thread):
            counts[when.month][role] += 1
        for month, c in counts.items():
            if c["user"]:
                groups[month, thread["workspace"]].append(
                    {
                        "tool": thread["tool"],
                        "key": key,
                        "users": c["user"],
                        "replies": c["assistant"],
                    }
                )
    # Small workspaces first so a high-volume project cannot dominate the index.
    result = [
        {
            "month": month,
            "workspace": space,
            "threads": sorted(items, key=lambda t: t["users"]),
        }
        for (month, space), items in groups.items()
    ]
    result.sort(
        key=lambda g: (
            g["month"],
            sum(t["users"] for t in g["threads"]),
            g["workspace"],
        )
    )
    return {"year": year, "groups": result}


def page(thread, key, cursor, size):
    messages = []
    active = False
    pos = 0
    for when, role, text in events(thread):
        if role == "user":
            active = bool(text)
        if not active or not text:
            continue
        start = max(0, cursor - pos)
        if start < len(text):
            if size == 0 or len(messages) == 100:
                return {"key": key, "messages": messages, "next": pos}
            part = text[start : start + size]
            messages.append(
                {"date": when.date().isoformat(), "role": role, "text": part}
            )
            size -= len(part)
            if start + len(part) < len(text):
                return {
                    "key": key,
                    "messages": messages,
                    "next": pos + start + len(part),
                }
        pos += len(text)
    if not messages:
        raise ValueError("没有可读交流，请核对会话、年度和游标。")
    return {"key": key, "messages": messages, "next": None}


def main(argv=None):
    parser = argparse.ArgumentParser(
        description="列出本机原始会话的匿名索引，或授权读取一段会话。",
        allow_abbrev=False,
    )
    parser.add_argument("--year", type=int, required=True)
    parser.add_argument(
        "--offset",
        type=float,
        default=dt.datetime.now().astimezone().utcoffset().total_seconds() / 3600,
    )
    parser.add_argument("--only", choices=["codex", "claude", "dsh"])
    parser.add_argument(
        "--dsh-home", type=Path, help="明确加入 DeepSeek Harness 原始会话目录"
    )
    parser.add_argument(
        "--codex-home", type=Path, default=os.getenv("CODEX_HOME") or "~/.codex"
    )
    parser.add_argument(
        "--claude-home",
        type=Path,
        default=os.getenv("CLAUDE_CONFIG_DIR") or "~/.claude",
    )
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument(
        "--list", action="store_true", help="按月及工作区列出代号和事件数，不含正文"
    )
    mode.add_argument("--read", metavar="KEY", help="读取一段会话在目标年度内的交流")
    parser.add_argument(
        "--allow-context",
        action="store_true",
        help="已获用户明确授权，将会话正文输出到标准输出",
    )
    parser.add_argument(
        "--cursor", type=int, default=0, help="使用上一页返回的 next 继续"
    )
    parser.add_argument(
        "--page-size",
        type=int,
        default=6000,
        help="每页最多输出的正文字符数，默认 6000",
    )
    args = parser.parse_args(argv)
    if not 1000 <= args.year <= 9999 or not (
        -14 <= args.offset <= 14 and (args.offset * 60).is_integer()
    ):
        parser.error("请指定四位数年份和有效的 UTC 小时偏移")
    if args.read is not None and (
        not args.allow_context or not re.fullmatch("[a-f0-9]{14}", args.read)
    ):
        parser.error("--read 须提供完整代号并在明确获准后加 --allow-context")
    if args.list and (args.allow_context or args.cursor):
        parser.error("--list 只列索引，不能授权读取或续读")
    if args.cursor < 0 or not 1 <= args.page_size <= 24000:
        parser.error("游标不能为负，每页正文须为 1 至 24000 字符")
    try:
        threads = collect(args)
        if args.list:
            result = index(threads, args.year)
        elif args.read in threads:
            result = page(threads[args.read], args.read, args.cursor, args.page_size)
        else:
            raise ValueError("没有匹配的原始会话，请核对索引和数据来源。")
        print(json.dumps(result, ensure_ascii=False, separators=(",", ":")))
    except (ValueError, RuntimeError) as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except (OSError, EOFError):
        print("无法读取原始日志，请检查权限与压缩格式。", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

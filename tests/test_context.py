"""Synthetic, isolated rollouts. Never read local agent history in these tests."""

import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import letter_context as context

DATE = "2025-12-31T18:30:00Z"
LATER = "2026-02-15T03:04:05Z"


def event(kind, **values):
    top = kind in ("session_meta", "turn_context")
    return {
        "timestamp": DATE,
        "type": kind if top else "event_msg",
        "payload": values if top else {"type": kind, **values},
    }


def claude(role, content, **values):
    return {
        "timestamp": DATE,
        "type": role,
        "cwd": "/private-workspace",
        "sessionId": "private-session",
        "message": {"role": role, "content": content},
        **values,
    }


def write(path, *items):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        "".join(json.dumps(item) + "\n" for item in items), encoding="utf-8"
    )


META = event("session_meta", id="private-session", cwd="/private-workspace")
USER = event("user_message", message="private-question")
REPLY = event("agent_message", message="private-answer")


class ContextTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.rollout = self.root / "sessions" / "rollout-private.jsonl"
        self.project = self.root / "projects" / "private" / "private.jsonl"

    def cli(self, *args, failure=False):
        out, err = io.StringIO(), io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
            try:
                status = context.main(
                    [
                        "--year",
                        "2026",
                        "--offset",
                        "5.5",
                        "--codex-home",
                        str(self.root),
                        "--claude-home",
                        str(self.root),
                        *args,
                    ]
                )
            except SystemExit as exc:
                status = exc.code
        if failure:
            self.assertNotEqual(status, 0)
            self.assertFalse(out.getvalue())
            self.assertNotIn("private", err.getvalue())
            return
        self.assertEqual(status, 0, err.getvalue())
        return json.loads(out.getvalue())

    def key(self, *args):
        doc = self.cli("--list", *args)
        self.assertNotIn("private", json.dumps(doc))
        return doc["groups"][0]["threads"][0]["key"]

    def read(self, key, *args):
        return self.cli("--read", key, "--allow-context", *args)

    def test_index_only_uses_metadata_and_groups_by_size(self):
        write(self.rollout, META, USER, REPLY, dict(USER, timestamp=LATER))
        write(self.project, claude("user", "private prompt"))
        write(
            self.rollout.with_name("rollout-other.jsonl"),
            event("session_meta", id="private-other", cwd="/private-small"),
            event("user_message", message="private-other-user"),
        )
        with patch.object(context, "extract", side_effect=AssertionError):
            doc = self.cli("--list")
        self.assertNotIn("private", json.dumps(doc))
        small, shared, later = doc["groups"]
        self.assertEqual([group["month"] for group in doc["groups"]], [1, 1, 2])
        self.assertEqual(len(small["threads"]), 1)
        self.assertEqual(len(shared["threads"]), 2)
        self.assertEqual(shared["workspace"], later["workspace"])
        key = later["threads"][0]["key"]
        self.assertIn(
            {"tool": "codex", "key": key, "users": 1, "replies": 1}, shared["threads"]
        )
        self.assertEqual(
            self.key("--only", "claude"),
            next(t["key"] for t in shared["threads"] if t["tool"] == "claude"),
        )
        doc = self.read(key)
        self.assertEqual(
            [m["text"] for m in doc["messages"]],
            ["private-question", "private-answer", "private-question"],
        )
        self.assertIsNone(doc["next"])

    def test_authorization_scope_and_no_history_or_packs(self):
        write(self.rollout, META, USER)
        write(self.root / "history.jsonl", claude("user", "private"))
        write(self.root / "private.pack.json", {"rows": [USER]})
        key = self.key()
        with patch.object(context, "sources", side_effect=AssertionError):
            self.cli("--read", key, failure=True)
        for args in [
            ("--read", key, "--allow"),
            ("--read", key, "--allow-context", "--only", "claude"),
            ("--read", key, "--allow-context", "--offset", "0"),
            ("--read", "0" * len(key), "--allow-context"),
            (
                "--list",
                "--only",
                "codex",
                "--codex-home",
                str(self.root / "private.pack.json"),
            ),
        ]:
            with self.subTest(args=args):
                self.cli(*args, failure=True)

    def test_uuid_lookup_checks_content_and_skips_unrelated_files(self):
        sid = "12345678-1234-1234-1234-123456789abc"
        selected = self.rollout.with_name(f"rollout-test-{sid}.jsonl")
        write(selected, event("session_meta", id=sid), USER, REPLY)
        key = self.key()
        write(self.rollout, META, event("user_message", message="unrelated"))
        with patch.object(
            context, "open_rollout", wraps=context.open_rollout
        ) as opener:
            self.assertEqual(len(self.read(key)["messages"]), 2)
        opener.assert_called_once_with(selected)
        write(selected, META, USER)
        self.cli("--read", key, "--allow-context", failure=True)

    def test_page_boundary_and_embedded_instructions(self):
        write(
            self.project,
            claude("user", "问<environment_context>private</environment_context>"),
            *[claude("assistant", str(i)) for i in range(100)],
            claude("user", "private", promptSource="automation"),
            claude("assistant", "private"),
            claude("user", "追问"),
        )
        key = self.key()
        first = self.read(key)
        self.assertEqual(len(first["messages"]), 100)
        self.assertEqual(first["messages"][0]["text"], "问")
        second = self.read(key, "--cursor", str(first["next"]))
        self.assertEqual([m["text"] for m in second["messages"]], ["99", "追问"])
        self.assertIsNone(second["next"])

    def test_codex_echoes_automation_tools_and_year_boundary(self):
        write(
            self.rollout,
            META,
            dict(USER, timestamp="2025-12-31T18:29:59Z"),
            event("turn_context", turn_id="one"),
            event(
                "message", role="user", content="# AGENTS.md instructions for private"
            ),
            event("message", role="developer", content="private"),
            event("user_message", message="问"),
            event(
                "item_completed",
                item={
                    "type": "UserMessage",
                    "content": [
                        {"type": "Text", "text": "问"},
                        {"type": "image", "text": "private"},
                    ],
                },
            ),
            event("function_call_output", output="private"),
            event("agent_reasoning", text="private"),
            event("message", role="assistant", channel="analysis", content="private"),
            event("message", role="assistant", content="进展"),
            event(
                "message",
                role="assistant",
                content=[{"type": "output_text", "text": "答"}],
            ),
            event("agent_message", message="答"),
            event("task_started", turn_id="two", source="heartbeat"),
            USER,
            REPLY,
            event("turn_context", turn_id="three"),
            event("user_message", message="Automation: private"),
            REPLY,
            event("turn_context", turn_id="four"),
            event(
                "message", role="user", content=[{"type": "input_text", "text": "追问"}]
            ),
            event("message", role="assistant", content="后续"),
            dict(REPLY, timestamp="2027-01-01T00:00:00Z"),
        )
        write(
            self.rollout.with_name("rollout-agent.jsonl"),
            event("session_meta", id="agent", source={"subagent": {}}),
            USER,
            REPLY,
        )
        doc = self.read(self.key("--only", "codex"))
        self.assertEqual(
            [(m["date"], m["role"], m["text"]) for m in doc["messages"]],
            [
                ("2026-01-01", "user", "问"),
                ("2026-01-01", "assistant", "进展"),
                ("2026-01-01", "assistant", "答"),
                ("2026-01-01", "user", "追问"),
                ("2026-01-01", "assistant", "后续"),
            ],
        )

    def test_claude_skips_attachments_thinking_commands_and_synthetic(self):
        write(
            self.project,
            claude("system", "private"),
            claude("user", "<system-reminder>private</system-reminder>"),
            claude("assistant", "private"),
            claude("user", "/compact"),
            claude("user", "private", isCompactSummary=True),
            claude("user", "private", isSidechain=True),
            claude("user", "private", isMeta=True),
            claude(
                "user",
                [
                    {"type": "text", "text": "问"},
                    {"type": "image", "text": "private"},
                    {
                        "type": "text",
                        "text": "<system-reminder>private</system-reminder>",
                    },
                ],
            ),
            claude(
                "assistant",
                [
                    {"type": "thinking", "text": "private"},
                    {"type": "text", "text": "答"},
                    {"type": "tool_use", "text": "private"},
                ],
            ),
            claude("user", [{"type": "tool_result", "text": "private"}]),
            claude("assistant", "private", isApiErrorMessage=True),
            claude("assistant", "private", isSynthetic=True),
            claude("assistant", "继续", uuid="again"),
            claude("assistant", "继续", uuid="again"),
        )
        doc = self.read(self.key())
        self.assertEqual([m["text"] for m in doc["messages"]], ["问", "答", "继续"])

    def test_pagination_is_lossless_after_redacting_before_split(self):
        # Generate dummy field values in memory for testing the redactor.
        marker = "private-value"
        label = "EXAMPLE PRIVATE KEY"
        long = "这是一条很长的自然语言消息。" * 700 + "末尾的决定"
        write(
            self.rollout,
            META,
            event("user_message", message=long),
            event(
                "agent_message",
                message=(
                    f"第一行\nAuthorization: Bearer {marker}\n"
                    f'export API_KEY="{marker}"\n'
                    f"-----BEGIN {label}-----\n{marker}\n-----END {label}-----\n"
                    f"sk-proj-{marker}-{'x' * 15}\n"
                    f"{marker}0123456789" + "Ab2CD" * 100 + "\n最后一行"
                ),
            ),
        )
        key = self.key()
        cursor, parts = 0, []
        while cursor is not None:
            page = self.read(key, "--cursor", str(cursor), "--page-size", "401")
            parts.extend(m["text"] for m in page["messages"])
            self.assertTrue(page["next"] is None or page["next"] > cursor)
            cursor = page["next"]
        all_text = "".join(parts)
        self.assertTrue(all_text.startswith(long + "第一行"))
        self.assertTrue(all_text.endswith("最后一行"))
        self.assertNotIn("private-value", all_text)
        self.assertNotIn("Ab2CD", all_text)

    def test_zstd(self):
        try:
            from compression import zstd
        except ImportError:
            try:
                import zstandard as zstd
            except ImportError:
                self.skipTest("zstandard unavailable")
        path = self.root / "archived_sessions" / "rollout-test.jsonl.zst"
        path.parent.mkdir()
        with zstd.open(path, "wb") as out:
            for item in (META, USER, REPLY):
                out.write((json.dumps(item) + "\n").encode())
        self.assertEqual(len(self.read(self.key())["messages"]), 2)
        path.write_bytes(b"private broken input")
        self.cli("--list", failure=True)

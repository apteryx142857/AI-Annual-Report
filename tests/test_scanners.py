"""Only synthetic rollouts under a temporary directory, never the user's home."""

import io
import json
import os
import sys
import unittest
from contextlib import redirect_stderr
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

import scan
import scan_claude


def write(path, *events):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("".join(json.dumps(e) + "\n" for e in events), encoding="utf-8")


def event(stamp, kind, **fields):
    top = kind in ("turn_context", "session_meta", "token_usage_record")
    return {
        "timestamp": stamp,
        "type": kind if top else "event_msg",
        "payload": fields if top else dict(type=kind, **fields),
    }


DATE = "2024-01-01T00:00:00Z"
PATH = "/private-name/test-workspace"
META = event(DATE, "session_meta", id="private-session", cwd=PATH)
USER = {
    "timestamp": DATE,
    "sessionId": "private-session",
    "type": "user",
    "message": {"content": "fix private-prompt"},
    "uuid": "one",
    "cwd": PATH,
}


def reply(stamp=DATE, mid="reply", out=3):
    return {
        "timestamp": stamp,
        "type": "assistant",
        "sessionId": "private-session",
        "parentUuid": "one",
        "message": {
            "id": mid,
            "model": "a",
            "usage": {
                "input_tokens": 5,
                "cache_creation_input_tokens": 11,
                "cache_read_input_tokens": 7,
                "output_tokens": out,
            },
        },
    }


class ScannerTests(unittest.TestCase):
    def setUp(self):
        tmp = TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.home = Path(tmp.name)
        self.rollout = self.home / "sessions" / "rollout-sample.jsonl"
        self.project = self.home / "projects" / "workspace" / "session.jsonl"

    def check_private(self, pack):
        for marker in ("private-", "test-workspace"):
            self.assertNotIn(marker, json.dumps(pack, ensure_ascii=False))
        (row,) = pack["rows"]
        self.assertNotIn("tags", row)
        self.assertNotIn("title", row)
        self.assertEqual(len(row["id"]), 24)
        self.assertEqual(row["prefix"], row["id"][:14])

    def test_empty(self):
        for module in (scan, scan_claude):
            pack = module.collect(self.home / "missing", "Computer", 2024, 5.5)
            self.assertEqual(pack["rows"], [])
            self.assertEqual(pack["device"], "Computer")
            self.assertEqual(pack["year"], 2024)
            self.assertEqual(pack["offset"], 5.5)

    def test_codex_modern_and_legacy(self):
        counts = {"input_tokens": 100, "cached_input_tokens": 70, "output_tokens": 9}
        snapshot = event(
            DATE, "token_usage_record", response_id="private-response", usage=counts
        )
        write(
            self.rollout,
            None,
            META,
            {"payload": None},
            event(DATE, "turn_context", turn_id="t", model="a"),
            event(DATE, "user_message", message="private-prompt"),
            event(
                DATE,
                "item_completed",
                item={
                    "type": "UserMessage",
                    "id": "private-item",
                    "content": [None, {"text": "debug private-prompt"}],
                },
            ),
            event(
                DATE,
                "token_count",
                info={
                    "total_token_usage": {"total_tokens": 101},
                    "last_token_usage": counts,
                },
            ),
            snapshot,
            snapshot,
            event(DATE, "task_started", turn_id="second"),
            event(DATE, "user_message", message="heartbeat", source="heartbeat"),
            event(DATE, "token_usage_record", response_id="skip", usage=counts),
        )
        pack = scan.collect(self.home, "A", 2024, 5.5)
        self.check_private(pack)
        (row,) = pack["rows"]
        (msg,) = row["msgs"]
        self.assertEqual(msg[:2], ["010105", "a"])
        self.assertEqual(row["days"], {msg[2]: {"0101": [100, 70, 9]}})
        self.assertEqual(row["late"], ["01010530", ""])
        public = scan.collect(self.rollout, "B", 2024, 5.5, True)["rows"][0]
        self.assertEqual(public["name"], "test-workspace")
        self.assertEqual(public["id"], row["id"])

    def test_codex_calendar_and_sources(self):
        write(
            self.rollout,
            META,
            event("2023-12-31T18:29:00Z", "user_message", message="last year"),
            event("2023-12-31T18:30:00Z", "user_message", message="first minute"),
            event("2024-02-29T01:29:00Z", "user_message", message="code"),
            event("2024-04-01T01:30:00Z", "user_message", message="install"),
            event("2024-06-01T18:29:00Z", "user_message", message="install"),
            event("2024-12-31T18:30:00Z", "user_message", message="next year"),
        )
        for source in ("exec", {"subagent": {}}):
            write(
                self.rollout.with_name(f"rollout-{type(source).__name__}.jsonl"),
                event(DATE, "session_meta", id="ignored", source=source),
                event(DATE, "user_message", message="ignored"),
            )
        (row,) = scan.collect(self.home, "A", 2024, 5.5)["rows"]
        self.assertEqual(row["late"], ["02290659", ""])
        self.assertEqual(
            [m[0] for m in row["msgs"]], ["010100", "022906", "040107", "060123"]
        )

    def test_codex_metadata_independent_of_content(self):
        def sample(value):
            # Deliberately put the message before the metadata on this legacy line.
            raw = {
                "payload": {"content": value, "role": "user", "type": "message"},
                "type": "response_item",
                "timestamp": DATE,
            }
            write(
                self.rollout,
                META,
                raw,
                event(DATE, "user_message", turn_id="u", message=value),
                event(
                    DATE,
                    "item_completed",
                    turn_id="v",
                    item={"type": "UserMessage", "content": [{"text": value}]},
                ),
                event(DATE, "user_message", turn_id="w"),
            )
            return scan.collect(self.home, "A", 2024, 0, True, True)

        original = sample(None)
        (row,) = original["rows"]
        self.assertEqual(len(row["msgs"]), 4)
        self.assertNotIn("title", row)
        self.assertNotIn("tags", row)
        for value in (
            "",
            "heartbeat",
            "# AGENTS.md instructions for private-",
            "bug" * 2000,
        ):
            self.assertEqual(sample(value), original)

    def test_codex_titles_require_opt_in_and_an_index(self):
        write(self.rollout, META, event(DATE, "user_message", message="private-prompt"))
        index = self.home / "session_index.jsonl"
        write(
            index,
            {"id": "private-session", "thread_name": "old"},
            {"id": "private-session", "thread_name": "Notebook UI"},
            {"id": "unknown", "thread_name": "private-unrelated"},
        )
        with patch("scan.session_titles", side_effect=AssertionError):
            self.check_private(scan.collect(self.home, "A", 2024, 0))
            (workspace,) = scan.collect(self.home, "A", 2024, 0, True)["rows"]
            self.assertNotIn("title", workspace)
        (named,) = scan.collect(self.home, "A", 2024, 0, session_names=True)["rows"]
        self.assertEqual(named["title"], "Notebook UI")
        self.assertNotEqual(named["name"], "test-workspace")
        self.assertNotIn("private-", json.dumps(named))
        index.rename(self.home / "other.jsonl")
        index.symlink_to(self.home / "other.jsonl")
        (row,) = scan.collect(self.home, "A", 2024, 0, True, True)["rows"]
        self.assertNotIn("title", row)

    def test_names_suppress_paths_and_known_accounts(self):
        with patch.dict(os.environ, USER="local-account"):
            for name in (
                "/home/path",
                r"C:\secret",
                "two\nlines",
                "local-account",
                "x@y",
            ):
                self.assertFalse(scan.display_name(name))
            for home in (
                "/Users/test-account",
                "/home/test-account",
                r"C:\Users\test-account",
            ):
                row = scan.new_row("sample", home, True)
                self.assertTrue(row["name"].startswith("工作区 "))
                self.assertFalse(
                    scan.display_name("test-account changed settings", home)
                )

    def test_zstd_missing_is_explicit(self):
        path = self.home / "rollout-compressed.jsonl.zst"
        path.touch()
        with (
            patch.dict(sys.modules, {"compression": None, "zstandard": None}),
            self.assertRaisesRegex(RuntimeError, "zstandard"),
        ):
            scan.collect(path, "A", 2024, 0)

    def test_archived_zstd(self):
        try:
            from compression import zstd
        except ImportError:
            try:
                import zstandard as zstd
            except ImportError:
                self.skipTest("zstandard unavailable")
        path = self.home / "archived_sessions" / "rollout-archive.jsonl.zst"
        path.parent.mkdir()
        with zstd.open(path, "wb") as out:
            for e in [META, event(DATE, "user_message", message="archived prompt")]:
                out.write((json.dumps(e) + "\n").encode())
        pack = scan.collect(self.home, "A", 2024, 0)
        self.assertEqual(len(pack["rows"][0]["msgs"]), 1)

    def test_codex_automated_turn_and_legacy_boundary(self):
        summary = {
            "total_token_usage": {"total_tokens": 15},
            "last_token_usage": {"input_tokens": 10, "output_tokens": 5},
        }
        write(
            self.rollout,
            META,
            event("2023-12-31T23:59:00Z", "token_count", info=summary),
            event(DATE, "turn_context", turn_id="first"),
            event(DATE, "user_message", message="first question"),
            event(DATE, "token_count", info=summary),
            event(DATE, "turn_context", turn_id="auto", source="heartbeat"),
            event(DATE, "user_message", message="scheduled task"),
        )
        (row,) = scan.collect(self.home, "A", 2024, 0)["rows"]
        self.assertEqual(len(row["msgs"]), 1)
        self.assertEqual(row["days"], {})

    def test_history_only(self):
        events = [
            {
                "sessionId": "private-session",
                "project": PATH,
                "display": text,
                "timestamp": 1704067200000 + n,
            }
            for n, text in enumerate(
                (
                    None,
                    "",
                    "/compact",
                    "!git status",
                    "Heartbeat: bot",
                    "/dir/file private-prompt",
                    "! Could you fix this?",
                )
            )
        ]
        write(
            self.home / "history.jsonl",
            [],
            *events,
            dict(events[0], timestamp=1704067300000, isMeta=True),
            dict(events[0], timestamp=1704067400000, promptSource="automation"),
        )
        pack = scan_claude.collect(self.home, "A", 2024, 0)
        self.check_private(pack)
        self.assertEqual(
            [m[1] for m in pack["rows"][0]["msgs"]], ["未知"] * len(events)
        )
        self.assertEqual(pack["usage"]["annual"], {})

    def test_projects_only(self):
        write(
            self.project,
            USER,
            reply(out=1),
            reply(),
            reply(),
            dict(USER, isSidechain=True, uuid="ignored", timestamp=1704067300),
            dict(USER, isMeta=True, uuid="meta", timestamp=1704067301),
            dict(USER, isCompactSummary=True, uuid="compact", timestamp=1704067302),
            dict(USER, toolUseResult={}, uuid="result", timestamp=1704067303),
            dict(
                USER,
                uuid="tool",
                timestamp=1704067304,
                message={"content": [{"type": "tool_result", "text": "ignored"}]},
            ),
        )
        write(
            self.project.parent / "subagents" / "child.jsonl", USER, reply(mid="child")
        )
        pack = scan_claude.collect(self.home, "A", 2024, 0)
        self.check_private(pack)
        (row,) = pack["rows"]
        (msg,) = row["msgs"]
        self.assertEqual(row["days"], {msg[2]: {"0101": [23, 7, 3]}})
        self.assertEqual(row["late"], ["01010000", ""])
        self.assertEqual(msg[1], "a")
        self.assertEqual(pack["usage"]["modelCache"][0], {"a": [23, 7]})
        self.assertEqual(pack["usage"]["annual"], {"a": [5, 7, 11, 3]})

    def test_claude_history_and_projects_match_by_time_and_id(self):
        def sample(value):
            write(
                self.home / "history.jsonl",
                {"sessionId": "private-session", "timestamp": DATE, "display": value},
                {
                    "sessionId": "private-session",
                    "timestamp": 1704067220,
                    "uuid": "later",
                },
            )
            write(
                self.project,
                dict(USER, timestamp=1704067200500, message={"content": value}),
                reply(),
                dict(USER, timestamp=1704067350, uuid="later", promptSource="queued"),
                dict(reply(mid="other"), parentUuid="later"),
            )
            return scan_claude.collect(self.home, "A", 2024, 0, True, True)

        original = sample(None)
        (row,) = original["rows"]
        self.assertEqual([m[1] for m in row["msgs"]], ["a", "a"])
        self.assertEqual(original["usage"]["supplemented"], 0)
        self.assertNotIn("title", row)
        for body in ("", "/compact", "!git", "heartbeat", "fix private-prompt"):
            self.assertEqual(sample(body), original)

    def test_claude_matching_does_not_use_identical_text(self):
        # A queued message two minutes later has no shared ID.
        write(
            self.home / "history.jsonl",
            {
                "sessionId": "private-session",
                "timestamp": DATE,
                "display": "fix private-prompt",
            },
        )
        write(self.project, dict(USER, timestamp=1704067320, promptSource="queued"))
        pack = scan_claude.collect(self.home, "A", 2024, 0)
        self.check_private(pack)
        self.assertEqual(len(pack["rows"][0]["msgs"]), 2)
        self.assertEqual(pack["usage"]["supplemented"], 1)

    def test_claude_titles_are_independent_of_workspace_names(self):
        ai = {"sessionId": "private-session", "type": "ai-title", "aiTitle": "AI title"}
        custom = {
            "sessionId": "private-session",
            "type": "custom-title",
            "customTitle": "My title",
        }
        for titles, expected in (
            ([], None),
            ([ai], "AI title"),
            ([ai, dict(ai, aiTitle="Revised title")], "Revised title"),
            ([custom, ai], "My title"),
            ([ai, custom], "My title"),
            ([dict(custom, customTitle=PATH)], None),
        ):
            write(self.project, USER, *titles)
            self.check_private(scan_claude.collect(self.home, "A", 2024, 0))
            for show_names in (False, True):
                (row,) = scan_claude.collect(
                    self.home, "A", 2024, 0, show_names, session_names=True
                )["rows"]
                self.assertEqual(row.get("title"), expected)
                self.assertEqual(row["name"] == "test-workspace", show_names)
                self.assertNotIn("private-", json.dumps(row))

    def test_cache_and_history_overlap(self):
        write(self.project, USER, reply(), reply("2024-02-01T02:00:00Z", "second"))
        write(
            self.home / "history.jsonl",
            {
                "sessionId": "private-session",
                "display": "fix private-prompt",
                "timestamp": 1704067200,
            },
        )
        cache = {
            "lastComputedDate": "2024-01-31",
            "dailyModelTokens": [{"date": "2024-01-01", "tokensByModel": {"a": 10}}],
            "modelUsage": {
                "a": {
                    "inputTokens": 8,
                    "cacheReadInputTokens": 20,
                    "cacheCreationInputTokens": 9,
                    "outputTokens": 2,
                }
            },
        }
        write(self.home / "stats-cache.json", cache)
        pack = scan_claude.collect(self.home, "A", 2024, 0, True)
        (row,) = pack["rows"]
        self.assertEqual(row["name"], "test-workspace")
        self.assertEqual(len(row["msgs"]), 1)
        usage = pack["usage"]
        self.assertEqual(usage["annual"], {"a": [13, 27, 20, 5]})
        self.assertEqual(usage["months"][:2], [{"a": [10, 0, 0]}, {"a": [8, 7, 11]}])
        self.assertEqual(usage["modelCache"][:2], [{}, {"a": [23, 7]}])
        for bad in (
            dict(cache, modelUsage={}),
            dict(cache, lastComputedDate="2025-01-01"),
            {"dailyModelTokens": None},
            None,
        ):
            write(self.home / "stats-cache.json", bad)
            with redirect_stderr(io.StringIO()) as warnings:
                usage = scan_claude.collect(self.home, "A", 2024, 0)["usage"]
            self.assertTrue(warnings.getvalue())
            self.assertEqual(usage["through"], "")
            self.assertEqual(usage["annual"], {"a": [10, 14, 22, 6]})


if __name__ == "__main__":
    unittest.main()

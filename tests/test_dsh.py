"""Synthetic DeepSeek Harness logs. Never scan a developer's actual home."""

import datetime as dt
import json
import os
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

import scan_dsh
from build import aggregate, night_story
from scan import zstd_module

ROOT = Path(__file__).resolve().parents[1]
NOW = int(dt.datetime(2026, 1, 31, 15, 30, tzinfo=dt.UTC).timestamp() * 1000)
LATER = NOW + 3600_000
USAGE = {
    "inputTokens": 10,
    "cacheReadTokens": 60,
    "cacheWriteTokens": 5,
    "outputTokens": 9,
    "reasoningTokens": 4,
    "totalTokens": 84,
}
HEADER = {
    "type": "session",
    "version": 4,
    "id": "sample-conversation",
    "createdAt": NOW,
    "cwd": "/demo/sample-studio",
    "isSeeded": False,
    "delegationDepth": 0,
}


def event(kind, when=NOW, **data):
    return {"type": kind, "time": when, "data": data}


def human(uid="sample-input", **source):
    return event(
        "user/message",
        id=uid,
        role="user",
        source={"kind": "user", **source},
        content=[{"type": "text", "text": "sample prompt for the letter"}],
    )


def reply(step=1, model="deepseek-v4-flash", when=NOW, usage=USAGE):
    message = {
        "id": f"response-{step}",
        "role": "assistant",
        "source": {"kind": "model", "provider": "demo", "model": model},
        "content": [
            {"type": "text", "text": "sample visible reply"},
            {"type": "reasoning", "text": "hidden thought"},
            {"type": "tool-call", "arguments": "hidden call"},
        ],
    }
    return event(
        "assistant/message", when, turn=1, step=step, message=message, usage=usage
    )


def lines(header, *events):
    rows = [header, *(dict(e, seq=i) for i, e in enumerate(events))]
    return b"".join(json.dumps(row).encode() + b"\n" for row in rows)


class DshTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.home = self.root / ".dsh"
        self.log = self.home / "sessions" / "--demo--" / "id" / "session.v4.jsonl"
        self.log.parent.mkdir(parents=True)
        self.log.write_bytes(
            lines(
                HEADER,
                event("turn/start", turn=1),
                human(),
                human("auto-reminder", kind="runtime-context"),
                event("session/title", title="Sample title"),
                reply(),
                reply(2, "deepseek-v4-pro", LATER),
            )
        )

    def cli(self, *args, reader=False, fail=False):
        env = dict(
            os.environ,
            HOME=str(self.root),
            DSH_HOME=str(self.home),
            CODEX_HOME=str(self.root / "codex"),
            CLAUDE_CONFIG_DIR=str(self.root / "claude"),
            USERPROFILE=str(self.root),
            APPDATA=str(self.root),
        )
        script = ROOT / ("letter_context.py" if reader else "report.py")
        result = subprocess.run(
            [
                sys.executable,
                "-B",
                str(script),
                "--year",
                "2026",
                "--offset",
                "8",
                *map(str, args),
            ],
            cwd=self.root,
            env=env,
            check=False,
            capture_output=True,
            text=True,
        )
        self.assertEqual(result.returncode == 0, not fail, result.stderr)
        return result.stdout

    def scan(self):
        return scan_dsh.collect(self.home, "Demo", 2026, 8, True)

    def test_independent_steps_model_changes_and_month_boundary(self):
        pack = self.scan()
        self.assertEqual(pack["product"], "DeepSeek Harness")
        (row,) = pack["rows"]
        self.assertEqual(row["name"], "sample-studio")
        self.assertNotIn("title", row)
        self.assertEqual(
            [m[:2] for m in row["msgs"]], [["013123", "deepseek-v4-flash"]]
        )
        self.assertEqual(night_story([pack])["time"], "23:30")
        usage, cache = {}, {}
        data = aggregate([pack], usage, cache)
        self.assertEqual(data[0][4], {"0131": [75, 60, 9], "0201": [75, 60, 9]})
        self.assertEqual(usage["dsh"][0], {"deepseek-v4-flash": 84})
        self.assertEqual(usage["dsh"][1], {"deepseek-v4-pro": 84})
        self.assertEqual(cache["dsh"][1], {"deepseek-v4-pro": [75, 60]})

    def test_generations_forks_and_subagents(self):
        older = self.log.with_name("session.jsonl")
        older.write_bytes(lines(dict(HEADER, version=0), human("legacy")))
        self.log.write_bytes(
            lines(
                dict(HEADER, isSeeded=True, origin="rewind", parentSession="parent"),
                human("old"),
                reply(),
                event("session/end-seed", inherited=True),
                human("old2"),
                reply(),
                event("session/end-seed", inherited=True),
                human(),
                event("session/end-seed"),
                reply(),
            )
        )
        child = self.log.parent.parent / "kid" / self.log.name
        child.parent.mkdir()
        child.write_bytes(
            lines(dict(HEADER, id="agent", origin="subagent"), human(), reply())
        )
        (row,) = self.scan()["rows"]
        self.assertEqual((len(row["msgs"]), len(row["days"])), (1, 1))
        self.assertEqual(
            row["msgs"], scan_dsh.collect(self.log, "Demo", 2026, 8)["rows"][0]["msgs"]
        )

    def test_legacy_stream_fallback_and_retries(self):
        chunk = {"type": "usage", "usage": USAGE}
        self.log.unlink()
        self.log.with_name("session.jsonl").write_bytes(
            lines(
                dict(HEADER, version=0, seedLength=1),
                human("inherited"),
                human(),
                event(
                    "request/header", header={"config": {"model": "deepseek-v4-flash"}}
                ),
                event("assistant/chunk", turn=1, step=1, chunk=chunk),
                reply(),  # same settlement, not an additional bill
                event("llm/retry-started", turn=1, step=1),
                event(
                    "assistant/attempt",
                    turn=1,
                    step=1,
                    stream=[
                        {"type": "chunk", "chunk": chunk},
                        {"type": "chunk", "chunk": {"type": "finish"}},
                    ],
                ),
                reply(),
            )
        )
        (row,) = self.scan()["rows"]
        self.assertEqual(len(row["msgs"]), 1)
        self.assertEqual(len(row["days"]), 3)

    def test_legacy_messages_deduplicate_after_migration(self):
        text = [{"type": "text", "text": "demo steer"}]
        source = {"kind": "user"}
        self.log.write_bytes(
            lines(
                dict(HEADER, version=0),
                event("steering/message", turn=1, content=text, source=source),
                event("steering/message", turn=1, message=human("wrapped")["data"]),
                event(
                    "assistant/chunk",
                    turn=1,
                    step=1,
                    chunk={"type": "usage", "usage": USAGE},
                ),
                event(
                    "assistant/message",
                    turn=1,
                    step=1,
                    provenance={"model": "deepseek-v4-flash"},
                    content=[{"type": "text", "text": "legacy answer"}],
                    usage=USAGE,
                ),
            )
        )
        old = self.scan()
        index = json.loads(self.cli("--only", "dsh", "--list", reader=True))
        key = index["groups"][0]["threads"][0]["key"]
        page = self.cli("--only", "dsh", "--read", key, "--allow-context", reader=True)
        self.assertIn("demo steer", page)
        self.assertIn("legacy answer", page)
        self.log.write_bytes(
            lines(
                HEADER,
                event("turn/start", turn=1),
                human(f"legacy-message:{HEADER['id']}:0"),
                human("wrapped"),
                event("request/context", model="deepseek-v4-flash"),
                reply(),
            )
        )
        new = self.scan()
        self.assertEqual(old["rows"][0]["msgs"], new["rows"][0]["msgs"])
        usage = {}
        (row,) = aggregate([dict(old, device="Early"), new], usage)
        self.assertEqual(len(row[3]), 2)
        self.assertEqual(usage["dsh"][0], {"deepseek-v4-flash": 84})

    def test_letter_skips_autonomous_turns(self):
        answer = reply(3)
        answer["data"]["message"]["content"][0]["text"] = "private scheduled reply"
        self.log.write_bytes(
            lines(
                HEADER,
                event("turn/start", turn=1),
                human(),
                reply(),
                event("turn/end", turn=1),
                event("turn/start", turn=2),
                human("automatic", kind="schedule"),
                answer,
            )
        )
        index = json.loads(self.cli("--only", "dsh", "--list", reader=True))
        thread = index["groups"][0]["threads"][0]
        self.assertEqual(thread["replies"], 1)
        page = self.cli(
            "--only", "dsh", "--read", thread["key"], "--allow-context", reader=True
        )
        self.assertNotIn("private scheduled", page)

    def test_multiframe_zstd_and_malformed_tail(self):
        try:
            zstd = zstd_module()
        except RuntimeError:
            self.skipTest("Zstandard unavailable")
        first, rest = self.log.read_bytes().split(b"\n", 1)
        self.log.unlink()
        self.log.with_suffix(".jsonl.zstd").write_bytes(
            zstd.compress(first + b"\n") + zstd.compress(rest + b"{")
        )
        (row,) = self.scan()["rows"]
        self.assertEqual((len(row["days"]), row["bad"]), (2, 1))

    def test_archive_pack_dedup_and_privacy(self):
        portable = self.root / "travel.tar.gz"
        self.cli(
            "--only", "dsh", "--no-show-names", "--device", "A", "--export", portable
        )
        out = self.root / "review.html"
        self.cli("--no-local", "--only", "dsh", portable, portable, "-o", out)
        html = out.read_text()
        for hidden in (
            "sample-input",
            "sample-conversation",
            "sample-studio",
            "Sample title",
            "sample prompt for the letter",
            "sample visible reply",
            "hidden thought",
            "hidden call",
        ):
            self.assertFalse(hidden in html, hidden)
        rows, _, usage, _, cache, _, _ = json.JSONDecoder().raw_decode(
            html.split("modelCache, night, report]=", 1)[1]
        )[0]
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0][7], "DeepSeek Harness")
        self.assertEqual(usage["dsh"][1], {"deepseek-v4-pro": 84})
        self.assertEqual(cache["dsh"][1], {"deepseek-v4-pro": [75, 60]})
        archive = self.root / "sessions.zip"
        with zipfile.ZipFile(archive, "w") as f:
            f.writestr(
                ".dsh/sessions/demo/id/session.jsonl",
                lines(dict(HEADER, id="old"), human()),
            )
            f.write(self.log, ".dsh/sessions/demo/id/" + self.log.name)
        self.cli(
            "--no-local",
            archive,
            "--show-session-names",
            "--export",
            "travel.pack.json",
        )
        (pack,) = json.loads((self.root / "travel.pack.json").read_text())["packs"]
        self.assertEqual(len(pack["rows"]), 1)
        self.assertEqual(pack["rows"][0]["title"], "Sample title")
        self.assertEqual(pack["rows"][0]["name"], "sample-studio")

    def test_explicit_letter_access_and_content_filtering(self):
        self.assertFalse(json.loads(self.cli("--list", reader=True))["groups"])
        index = self.cli("--only", "dsh", "--list", reader=True)
        self.assertNotIn("sample prompt", index)
        key = json.loads(index)["groups"][0]["threads"][0]["key"]
        self.cli("--only", "dsh", "--read", key, reader=True, fail=True)
        page = self.cli("--only", "dsh", "--read", key, "--allow-context", reader=True)
        self.assertEqual(page.count("sample prompt for the letter"), 1)
        self.assertIn("sample visible reply", page)
        self.assertNotIn("hidden", page)

    def test_default_discovery_and_explicit_path(self):
        other = self.home / "plugins" / "session.jsonl"
        other.parent.mkdir()
        other.write_bytes(lines(dict(HEADER, id="other"), human()))
        self.cli("--export", "all.pack.json")
        (pack,) = json.loads((self.root / "all.pack.json").read_text())["packs"]
        self.assertEqual(pack["product"], "DeepSeek Harness")
        self.assertEqual(len(pack["rows"]), 1)
        self.cli(
            "--only",
            "dsh",
            "--dsh-home",
            self.home / "sessions",
            "--export",
            "one.pack.json",
        )
        self.assertEqual(
            (self.root / "one.pack.json").read_bytes(),
            (self.root / "all.pack.json").read_bytes(),
        )
        self.cli("--demo", "--dsh-home", self.home, fail=True)
        self.cli("--only", "codex", "--export", "other.pack.json", fail=True)

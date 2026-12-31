"""End-to-end CLI tests using synthetic rollouts and isolated home directories."""

import gzip
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import unittest
import zipfile
from pathlib import Path

from demo import MODELS, SAMPLE_LETTER, STUDIOS

CLI = Path(__file__).resolve().parents[1] / "report.py"
PROMPT = "private-prompt-marker-d63a"
FILENAME = "rollout-private-file-d63a.jsonl"
WORKSPACE = "private-directory-d63a"
MODEL = "synthetic-model"
PAYLOAD = re.compile(
    r"const\s*\[\s*data\s*,\s*devices\s*,\s*modelUsage\s*,\s*claude\s*,"
    r"\s*modelCache\s*,\s*night\s*,\s*report\s*\]\s*=\s*"
)


def rollout(workspace, suffix):
    thread = "synthetic-private-thread-" + suffix
    born = "2023-12-31T15:55:00Z"
    events = []

    def add(when, kind, **payload):
        events.append({"timestamp": when, "type": kind, "payload": payload})

    add(
        born,
        "session_meta",
        id=thread,
        source="cli",
        timestamp=born,
        cwd=str(workspace),
    )
    # At UTC+8, the middle two turns land in the first hour of 2024.
    for i, stamp in enumerate(
        (
            "2023-12-31T15:59:00Z",
            "2023-12-31T16:03:00Z",
            "2023-12-31T16:58:00Z",
            "2024-12-31T16:00:00Z",
        )
    ):
        turn = f"synthetic-private-turn-{suffix}-{i}"
        add(stamp, "turn_context", turn_id=turn, model=MODEL)
        add(
            stamp,
            "event_msg",
            type="item_completed",
            turn_id=turn,
            item={
                "type": "UserMessage",
                "id": f"synthetic-private-item-{suffix}-{i}",
                "content": [{"type": "text", "text": PROMPT}],
            },
        )
        add(
            stamp,
            "token_usage_record",
            turn_id=turn,
            thread_id=thread,
            response_id=f"synthetic-private-response-{suffix}-{i}",
            usage={"input_tokens": 50, "cached_input_tokens": 20, "output_tokens": 7},
        )
    return b"".join(json.dumps(event).encode() + b"\n" for event in events)


class ReportCLITest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.workspace = self.root / WORKSPACE
        self.home = self.root / "synthetic-home"
        self.sessions = self.home / "sessions"
        self.sessions.mkdir(parents=True)
        self.log = self.sessions / FILENAME
        self.log.write_bytes(rollout(self.workspace, "original"))
        self.output = self.root / "review.html"
        self.pack = self.root / "Laptop.pack.json.gz"
        self.env = dict(os.environ)
        isolated = self.root / "isolated"
        isolated.mkdir()
        self.env.update(
            HOME=str(isolated),
            USERPROFILE=str(isolated),
            CODEX_HOME=str(isolated / ".codex"),
            DSH_HOME=str(isolated / ".dsh"),
            CLAUDE_CONFIG_DIR=str(isolated / ".claude"),
            PYTHONDONTWRITEBYTECODE="1",
        )

    def cli(self, *args, success=True):
        result = subprocess.run(
            [sys.executable, "-B", str(CLI), *map(str, args)],
            cwd=self.root,
            env=self.env,
            text=True,
            capture_output=True,
            timeout=90,
            check=False,
        )
        log = result.stdout + result.stderr
        if success:
            self.assertEqual(result.returncode, 0, log)
        else:
            self.assertNotEqual(result.returncode, 0, log)
        return log

    def assert_private(self, text, *, named=False):
        if not named:
            self.assertFalse(WORKSPACE in text, "发现未隐藏的工作区名")
        for marker in (
            PROMPT,
            FILENAME,
            str(self.workspace),
            "synthetic-private-thread-",
            "synthetic-private-turn-",
            "synthetic-private-item-",
            "synthetic-private-response-",
        ):
            self.assertFalse(marker in text, "发现未经脱敏的原始字段：" + marker)

    def generate(self, *sources, n=1):
        self.cli(
            "--no-local",
            "--year",
            2024,
            "--offset",
            8,
            "--output",
            self.output,
            *sources,
        )
        html = self.output.read_text(encoding="utf-8")
        self.assert_private(html, named=True)
        self.assertNotRegex(
            html, r'(?i)<(?:script|img|link)\b[^>]*\b(?:src|href)=["\']https?://'
        )
        start = PAYLOAD.search(html)
        self.assertIsNotNone(start, "找不到报告内嵌的 JSON 数组")
        payload, _ = json.JSONDecoder().raw_decode(html, start.end())
        self.assertEqual(len(payload), 7)
        data = payload[0]
        self.assertEqual(len(data), n)
        self.assertEqual(len({row[0] for row in data}), n)
        for row in data:
            self.assertEqual(row[1].split(" · ")[0], WORKSPACE)
            self.assertEqual(sum(count for _, _, count in row[3]), 2)
            self.assertEqual(
                {(stamp, model) for stamp, model, _ in row[3]}, {("010100", MODEL)}
            )
            self.assertEqual(row[4], {"0101": [100, 40, 14]})

    def export(self, *, named=True):
        self.cli(
            "--year",
            2024,
            "--offset",
            8,
            "--device",
            "Laptop",
            "--only",
            "codex",
            "--codex-home",
            self.home,
            *([] if named else ["--no-show-names"]),
            "--export",
            self.pack,
        )
        self.assertTrue(self.pack.is_file())
        self.assertFalse(list(self.root.glob("*.html")), "只导出精简包时不应生成 HTML")
        with gzip.open(self.pack, "rt", encoding="utf-8") as f:
            raw = f.read()
        self.assert_private(raw, named=named)
        (pack,) = json.loads(raw)["packs"]
        self.assertEqual(pack["device"], "Laptop")
        (row,) = pack["rows"]
        if named:
            self.assertEqual(row["name"], WORKSPACE)
        else:
            self.assertNotIn("name", row)

    def test_session_directory(self):
        self.generate(self.sessions)

    def import_anonymously(self, *flags):
        common = ("--year", 2024, "--offset", 8, "--no-local", self.pack)
        log = self.cli(*common, *flags, "-o", self.output)
        html = self.output.read_text(encoding="utf-8")
        self.assert_private(log + html)
        payload, _ = json.JSONDecoder().raw_decode(html, PAYLOAD.search(html).end())
        self.assertRegex(payload[0][0][1], r"^工作区 [0-9a-f]{5}$")
        return log

    def test_hide_names_on_import_of_named_pack(self):
        self.export()
        self.assertNotIn("重新导出", self.import_anonymously("--no-show-names"))

    def test_missing_workspace_names_warn_by_default(self):
        self.export(named=False)
        for flags in ([], ["--show-names"], ["--no-show-names"]):
            with self.subTest(flags=flags):
                log = self.import_anonymously(*flags)
                self.assertEqual("重新导出" in log, "--no-show-names" not in flags)

    def test_mixed_archives_and_shared_threads(self):
        first, second = self.root / "first.zip", self.root / "second.tar.gz"
        with zipfile.ZipFile(first, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.write(self.log, "backup/.codex/sessions/2024/" + FILENAME)
            archive.writestr("backup/.codex/auth.json", PROMPT)
        with tarfile.open(second, "w:gz") as archive:
            for name, content in [
                (FILENAME, self.log.read_bytes()),
                ("rollout-second.jsonl", rollout(self.workspace, "second")),
            ]:
                item = tarfile.TarInfo("sessions/2024/" + name)
                item.size = len(content)
                archive.addfile(item, io.BytesIO(content))
        self.generate(first, second, n=2)

    def test_seven_zip(self):
        exe = shutil.which("7zz") or shutil.which("7z")
        bsdtar = shutil.which("bsdtar")
        if not exe and not bsdtar:
            self.skipTest("创建 7z 测试包需要 7zz、7z 或 bsdtar")
        path = self.root / "sessions.7z"
        args = (
            [exe, "a", "-t7z", str(path), "sessions"]
            if exe
            else [bsdtar, "--format=7zip", "-cf", str(path), "sessions"]
        )
        subprocess.run(
            args,
            cwd=self.home,
            env=self.env,
            check=True,
            capture_output=True,
            timeout=30,
        )
        self.generate(path)

    def test_export_and_reimport_duplicates(self):
        self.export()
        other = self.root / "duplicate.pack.json.gz"
        shutil.copyfile(self.pack, other)
        self.generate(self.pack, other)

    def test_pack_year_and_offset_must_match(self):
        self.export()
        for year, offset, hint in [
            (2023, 8, r"年|year"),
            (2024, 0, r"时区|偏移|offset|utc"),
        ]:
            with self.subTest(year=year, offset=offset):
                log = self.cli(
                    "--no-local",
                    "--year",
                    year,
                    "--offset",
                    offset,
                    "--output",
                    self.output,
                    self.pack,
                    success=False,
                )
                self.assertRegex(log.lower(), hint)
                self.assertFalse(self.output.exists())

    def test_letter_only_affects_prose(self):
        self.export()
        common = ("--year", 2024, "--offset", 8, "--no-local", self.pack)
        letter = self.root / "letter.txt"
        letter.write_text("你好！\n\n一封模拟测试来信。\n\nGPT", encoding="utf-8")
        quotes = self.root / "quotes.txt"
        lines = ["再试一次。", '这个 "a < b" 是什么意思？', "明年见！"]
        quotes.write_text("\n".join(lines), encoding="utf-8")

        def payload():
            html = self.output.read_text(encoding="utf-8")
            return json.JSONDecoder().raw_decode(html, PAYLOAD.search(html).end())[0]

        self.cli(*common, "-o", self.output)
        before = payload()
        self.assertEqual(before[-1].pop("letter"), "")
        self.assertNotIn("quotes", before[-1])
        self.cli(*common, "--letter", letter, "-o", self.output)
        after = payload()
        self.assertNotIn("quotes", after[-1])
        self.cli(*common, "--letter", letter, "--quotes", quotes, "-o", self.output)
        with_quotes = payload()
        self.assertEqual(with_quotes[-1].pop("quotes"), lines)
        self.assertEqual(with_quotes, after)
        self.assertIn(r"a \u003c b", self.output.read_text(encoding="utf-8"))
        self.assertEqual(after[-1].pop("letter"), letter.read_text(encoding="utf-8"))
        self.assertEqual(before, after)
        self.cli("--demo", "--letter", letter, success=False)
        self.cli(
            *common,
            "--letter",
            letter,
            "--export",
            self.root / "other.zip",
            success=False,
        )

    def test_quotes_require_personal_letter_and_protect_input(self):
        letter = self.root / "letter.txt"
        letter.write_text("你好！\n模拟正文。\nGPT", encoding="utf-8")
        quotes = self.root / "quotes.txt"
        quotes.write_text("第一句\n第二句\n第三句", encoding="utf-8")
        pair = ("--letter", letter, "--quotes", quotes)
        common = ("--year", 2024, "--offset", 8, "--no-local", self.sessions)
        self.cli(*common, "--quotes", quotes, "-o", self.output, success=False)
        self.cli("--demo", *pair, "-o", self.output, success=False)
        self.cli(*common, *pair, "--export", self.pack, success=False)
        self.assertFalse(self.pack.exists())
        self.assertFalse(self.output.exists())
        os.link(quotes, self.output)
        log = self.cli(*common, *pair, "-o", self.output, success=False)
        self.assertIn("不能覆盖", log)
        self.assertTrue(quotes.samefile(self.output))

    def test_names_independent_of_letter_and_each_other(self):
        title = "Illustrated timeline"
        (self.home / "session_index.jsonl").write_text(
            json.dumps(
                {"id": "synthetic-private-thread-original", "thread_name": title}
            )
            + "\n",
            encoding="utf-8",
        )
        common = (
            "--year",
            2024,
            "--offset",
            8,
            "--only",
            "codex",
            "--codex-home",
            self.home,
        )
        for name_flags, names in [
            ([], True),
            (["--show-names"], True),
            (["--show-workspace-names"], True),
            (["--no-show-names"], False),
        ]:
            for titles in (False, True):
                flags = name_flags + (["--show-session-names"] if titles else [])
                self.cli(*common, *flags, "-o", self.output)
                text = self.output.read_text(encoding="utf-8")
                self.assertEqual(title in text, titles)
                self.assertEqual(WORKSPACE in text, names)
                self.assertNotIn(PROMPT, text)
                self.assertIn('"letter":""', text)

    def test_protected_destinations(self):
        for filename, flag in (
            ("docs/demo.html", "-o"),
            ("source/layout.html", "-o"),
            ("template.html", "-o"),
        ):
            with self.subTest(filename=filename):
                log = self.cli("--demo", flag, CLI.parent / filename, success=False)
                self.assertIn("不能覆盖", log)

    def test_demo_offline_and_separate(self):
        self.env["CODEX_HOME"] = str(self.home)
        self.cli("--demo", "--year", 2026, "--offset", 0)
        files = list((self.root / "output").iterdir())
        self.assertEqual([f.name for f in files], ["demo-2026.html"])
        text = files[0].read_text(encoding="utf-8")
        payload, _ = json.JSONDecoder().raw_decode(text, PAYLOAD.search(text).end())
        self.assert_private(text)
        rows, devices, usage, claude, _, night, meta = payload
        self.assertTrue(meta["demo"])
        self.assertNotIn("quotes", meta)
        self.assertEqual(meta["letter"], SAMPLE_LETTER)
        self.assertEqual(len(devices), 5)
        self.assertEqual({d[0] for d in devices}, set(STUDIOS))
        places = {f"{w} · {d}" for d, (ws, _) in STUDIOS.items() for w in ws}
        self.assertEqual({r[1] for r in rows}, places)
        self.assertIn(night["directory"], {s.split(" · ")[0] for s in places})
        days, models = set(), set()
        monthly = [0] * 12
        for row in rows:
            project, device = row[1].split(" · ")
            self.assertIn(row[2], [f"{project} · {task}" for task in STUDIOS[device][1]])
            for stamp, model, _ in row[3]:
                days.add(stamp[:4])
                models.add(model)
            for day, (inputs, cached, output) in row[4].items():
                self.assertLessEqual(cached, inputs)
                monthly[int(day[:2]) - 1] += inputs + output
        self.assertEqual(len(days), 350)
        self.assertEqual(models, {m for labels in MODELS.values() for m in labels})
        self.assertTrue(50_000_000_000 < sum(monthly) < 60_000_000_000)
        for i, amount in enumerate(monthly):
            ledger = sum(sum(product[i].values()) for product in usage.values())
            ledger += sum(sum(v) for v in claude["months"][i].values())
            self.assertEqual(ledger, amount)
        self.assertEqual(
            sum(sum(v) for v in claude["annual"].values()),
            sum(sum(v) for month in claude["months"] for v in month.values()),
        )

    def test_hide_workspace_names_in_demo(self):
        self.cli("--demo", "--no-show-names", "-o", self.output)
        html = self.output.read_text(encoding="utf-8")
        payload, _ = json.JSONDecoder().raw_decode(html, PAYLOAD.search(html).end())
        self.assertTrue(payload[-1]["demo"])
        for row in payload[0]:
            self.assertRegex(row[1], r"^工作区 [0-9a-f]{5} · ")
        for projects, _ in STUDIOS.values():
            for project in projects:
                self.assertFalse(project in html, project)
        self.assert_private(html)

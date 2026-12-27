"""Exercise exports with isolated, synthetic Codex and Claude Code logs."""

import gzip
import json
import os
import subprocess
import sys
import tarfile
import tempfile
import unittest
import zipfile
from pathlib import Path

import scan
import scan_claude
from archives import open_sources
from build import night_story
from packs import FORMAT, clean_pack, export_file, read_packs

CLI = Path(__file__).resolve().parents[1] / "report.py"
PROMPT = "private prompt never to export"
CWD = "/not-public/hidden-workspace"
ARCHIVES = (".tar.gz", ".tgz", ".zip")


class PortableTest(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        logs = self.root / "sessions"
        logs.mkdir()
        stamps = ("01T23:59", "02T00:15", "03T06:25", "04T06:25")
        history = []
        for i, part in enumerate(stamps):
            stamp = "2024-04-" + part + ":00Z"
            sid = "private-session-" + str(i)
            events = [
                {"type": "session_meta", "payload": {"id": sid, "cwd": CWD}},
                {
                    "type": "event_msg",
                    "timestamp": stamp,
                    "payload": {"type": "user_message", "message": PROMPT},
                },
                {
                    "type": "token_usage_record",
                    "timestamp": stamp,
                    "payload": {"usage": {"input_tokens": 13, "output_tokens": 7}},
                },
            ]
            (logs / f"rollout-secret-{i}.jsonl").write_text(
                "".join(json.dumps(e) + "\n" for e in events), encoding="utf-8"
            )
            history.append(
                {
                    "sessionId": sid,
                    "display": PROMPT,
                    "timestamp": stamp,
                    "project": CWD,
                }
            )
        (self.root / "history.jsonl").write_text(
            "".join(json.dumps(e) + "\n" for e in history), encoding="utf-8"
        )
        (self.root / "auth.json").write_text(PROMPT, encoding="utf-8")
        self.packs = [
            module.collect(self.root, "Notebook", 2024, 0, True)
            for module in (scan, scan_claude)
        ]

    def contents(self, path):
        if path.suffix == ".zip":
            with zipfile.ZipFile(path) as archive:
                self.assertEqual(archive.comment, b"")
                (item,) = archive.infolist()
                self.assertEqual(item.filename, "summary.pack.json")
                self.assertEqual(item.date_time, (1980, 1, 1, 0, 0, 0))
                self.assertEqual((item.extra, item.comment), (b"", b""))
                return archive.read(item)
        if path.suffix == ".json":
            return path.read_bytes()
        # No original output filename, modification timestamp or OS-specific field.
        header = path.read_bytes()[:10]
        self.assertEqual(header[3:8], bytes(5))
        self.assertEqual(header[9], 255)
        if path.name.endswith(".json.gz"):
            return gzip.decompress(path.read_bytes())
        with tarfile.open(path, "r:gz") as archive:
            (item,) = archive.getmembers()
            self.assertEqual(item.name, "summary.pack.json")
            self.assertTrue(item.isfile())
            self.assertEqual((item.uid, item.gid, item.mtime), (0, 0, 0))
            self.assertEqual((item.uname, item.gname, item.pax_headers), ("", "", {}))
            return archive.extractfile(item).read()

    def test_single_member_and_metadata(self):
        for suffix in (*ARCHIVES, ".pack.json", ".pack.json.gz", ".annual.json.gz"):
            with self.subTest(suffix=suffix):
                first, second = (
                    self.root / (name + suffix) for name in ("private", "other")
                )
                export_file(first, self.packs)
                export_file(second, self.packs)
                self.assertEqual(first.read_bytes(), second.read_bytes())
                raw = self.contents(first)
                self.assertEqual(json.loads(raw)["format"], FORMAT)
                for marker in (
                    "private",
                    "not-public",
                    "hidden-workspace",
                    "rollout-secret",
                    "auth.json",
                ):
                    self.assertNotIn(marker.encode(), raw)
                with open_sources(first) as sources:
                    (path,) = sources
                    packs = read_packs(path, 2024, 0, False)
                self.assertEqual(len(packs), 2)
                original = [clean_pack(p, 2024, 0, False) for p in self.packs]
                self.assertEqual(night_story(packs), night_story(original))
                for restored, initial in zip(packs, original, strict=True):
                    for row in initial["rows"][:-1]:
                        row.pop("late")
                    self.assertEqual(restored, initial)

    def test_export_allowlist_and_grouped_night(self):
        codex, claude = self.packs
        codex["prompt"] = PROMPT
        claude["usage"]["fullText"] = PROMPT
        codex["rows"][0]["raw"] = PROMPT
        codex["rows"][0]["tags"] = {PROMPT: 1, "排查调试": 5}
        codex["rows"][-1]["late"][1] = "排查调试"
        # Split an input into fragments; choose a single late time even across them.
        parts = [
            dict(codex, rows=codex["rows"][:2]),
            dict(codex, rows=codex["rows"][2:]),
            claude,
            dict(codex, device="Desktop", rows=codex["rows"][:2]),
        ]
        path = self.root / "summary.zip"
        export_file(path, parts)
        raw = self.contents(path)
        self.assertNotIn(PROMPT.encode(), raw)
        self.assertNotIn(b'"name":', raw)
        self.assertNotIn(b'"tags":', raw)
        self.assertNotIn("排查调试".encode(), raw)
        exported = json.loads(raw)["packs"]
        self.assertEqual(
            [
                (p["device"], p["product"], r["late"][0])
                for p in exported
                for r in p["rows"]
                if "late" in r
            ],
            [
                ("Notebook", "Codex", "04040625"),
                ("Notebook", "Claude Code", "04040625"),
                ("Desktop", "Codex", "04020015"),
            ],
        )
        self.assertEqual(
            {r["cwd"] for p in exported for r in p["rows"]}, {scan.digest(CWD)}
        )
        self.assertTrue(all("late" in row for row in codex["rows"]))

    def test_export_api_names_require_opt_in_and_never_export_paths(self):
        path = self.root / "named.tgz"
        self.packs[0]["rows"][0]["name"] = CWD
        export_file(path, self.packs, show_names=True)
        raw = self.contents(path)
        self.assertNotIn(b"not-public", raw)
        self.assertIn(b"hidden-workspace", raw)
        with open_sources(path) as sources:
            packs = read_packs(sources[0], 2024, 0, False)
        self.assertNotIn("hidden-workspace", json.dumps(packs))

    def test_legacy_pack_loses_topics_even_when_names_are_retained(self):
        old = self.packs[0]
        for row in old["rows"]:
            row.update(tags={"代码实现": 12}, title="Example title", prompt=PROMPT)
            row["late"][1] = "代码实现"
        path = self.root / "legacy.pack.json"
        path.write_text(json.dumps(old), encoding="utf-8")
        (clean,) = read_packs(path, 2024, 0, True, session_names=True)
        for row in clean["rows"]:
            self.assertEqual(row["title"], "Example title")
            self.assertNotIn("tags", row)
            self.assertEqual(row["late"][1], "")
        self.assertNotIn(PROMPT, json.dumps(clean))

    def test_title_opt_in_independent_on_export_and_import(self):
        path = self.root / "titles.pack.json"
        title = "Example title"
        for pack in self.packs:
            for row, label in zip(
                pack["rows"], (title, CWD, r"C:\private\file", "a\nb"), strict=True
            ):
                row.update(title=label, text=PROMPT)
        for names in (False, True):
            for titles in (False, True):
                export_file(path, self.packs, show_names=names, session_names=titles)
                raw = self.contents(path)
                self.assertEqual(b"hidden-workspace" in raw, names)
                self.assertEqual(title.encode() in raw, titles)
                self.assertEqual(b'"title":' in raw, titles)
                self.assertNotIn(b"private", raw)
                self.assertNotIn(b"not-public", raw)
                for pack in read_packs(path, 2024, 0, names, session_names=True):
                    self.assertEqual(
                        [r["title"] for r in pack["rows"] if "title" in r],
                        [title] if titles else [],
                    )
                private = read_packs(path, 2024, 0, False)
                self.assertNotIn("hidden-workspace", json.dumps(private))
                self.assertNotIn("title", json.dumps(private))

    def test_unsupported_export_fails_before_write(self):
        for suffix in (".7z", ".tar", ".jsonl"):
            path = self.root / ("unsupported" + suffix)
            with self.subTest(suffix=suffix), self.assertRaises(ValueError):
                export_file(path, self.packs)
            self.assertFalse(path.exists())

    def test_cli_round_trip_matches_direct_report(self):
        env = dict(
            os.environ,
            HOME=str(self.root),
            USERPROFILE=str(self.root),
            CODEX_HOME=str(self.root),
            CLAUDE_CONFIG_DIR=str(self.root),
        )

        def cli(*args):
            subprocess.run(
                [
                    sys.executable,
                    "-B",
                    str(CLI),
                    "--year",
                    "2024",
                    "--offset",
                    "0",
                    *args,
                ],
                cwd=self.root,
                env=env,
                capture_output=True,
                timeout=30,
                check=True,
            )

        direct = self.root / "direct.html"
        cli("-o", direct)
        for suffix in ARCHIVES:
            with self.subTest(suffix=suffix):
                path = self.root / ("transfer" + suffix)
                cli("--export", path)
                raw = self.contents(path)
                self.assertNotIn(b"not-public", raw)
                exported = json.loads(raw)["packs"]
                self.assertEqual(
                    {p["product"] for p in exported}, {"Codex", "Claude Code"}
                )
                for pack in exported:
                    self.assertEqual(
                        {row["name"] for row in pack["rows"]}, {"hidden-workspace"}
                    )
                target = self.root / "from-archive.html"
                cli("--no-local", str(path), "-o", target)
                self.assertEqual(direct.read_bytes(), target.read_bytes())


if __name__ == "__main__":
    unittest.main()

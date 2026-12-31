"""Exercise the packed CLI offline from an unrelated working directory."""

import datetime as dt
import json
import os
import shutil
import subprocess
import tarfile
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILES = [
    "package.json",
    "README.md",
    "PRIVACY.md",
    "bin/ai-annual-report.mjs",
    "template.html",
    "report.py",
    "archives.py",
    "build.py",
    "demo.py",
    "dsh_sqlite.py",
    "narrative.py",
    "packs.py",
    "scan.py",
    "scan_claude.py",
    "scan_cursor.py",
    "scan_dsh.py",
    "requirements.txt",
]
NPM, NPX = shutil.which("npm"), shutil.which("npx")


@unittest.skipUnless(NPM and NPX, "npm and npx are required")
class NpxTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.cwd = self.root / "caller with spaces"
        self.cwd.mkdir()
        home = self.root / "home"
        home.mkdir()
        self.env = {
            k: os.environ[k]
            for k in ("PATH", "SYSTEMROOT", "COMSPEC", "PATHEXT", "LANG")
            if k in os.environ
        }
        self.env.update(
            HOME=str(home),
            USERPROFILE=str(home),
            APPDATA=str(home),
            LOCALAPPDATA=str(home),
            PYTHONUTF8="1",
            PYTHONNOUSERSITE="1",
            npm_config_cache=str(self.root / "cache"),
            npm_config_offline="true",
            npm_config_ignore_scripts="true",
            npm_config_update_notifier="false",
            npm_config_audit="false",
        )

    def command(self, cwd, *args, success=True):
        result = subprocess.run(
            args,
            cwd=cwd,
            env=self.env,
            stdin=subprocess.DEVNULL,
            capture_output=True,
            encoding="utf-8",
            timeout=60,
            check=False,
        )
        log = result.stdout + result.stderr
        self.assertEqual(result.returncode == 0, success, log)
        return log

    def test_offline_pack_and_run(self):
        # Do not pack a working tree without an explicit npm allowlist.
        self.assertTrue(json.loads((ROOT / "package.json").read_bytes()).get("files"))
        self.command(self.root, NPM, "pack", "--ignore-scripts", "--offline", ROOT)
        (archive,) = self.root.glob("ai-annual-report-*.tgz")
        with tarfile.open(archive, "r:gz") as tar:
            self.assertCountEqual(tar.getnames(), ["package/" + f for f in FILES])
            self.assertTrue(all(m.isfile() for m in tar))
            package = json.load(tar.extractfile("package/package.json"))
            for key in ("dependencies", "optionalDependencies", "peerDependencies"):
                self.assertFalse(package.get(key), key)
            self.assertEqual(
                tar.extractfile("package/template.html").read().count(b"__DATA__"), 1
            )

        # A bare absolute path can be mistaken for an executable by npx.
        cli = (NPX, "--yes", archive.as_uri(), "--lang", "zh", "--no-open")
        year = dt.datetime.now().astimezone().year
        first = self.cwd / f"ai-annual-report-demo-{year}.html"
        self.assertIn(str(first), self.command(self.cwd, *cli, "--demo"))
        self.assertTrue(b'"demo":true' in first.read_bytes())
        first.write_bytes(b"keep this file")
        second = first.with_name(first.stem + "-2.html")
        self.assertIn(str(second), self.command(self.cwd, *cli, "--demo"))
        self.assertEqual(first.read_bytes(), b"keep this file")
        self.assertTrue(b'"demo":true' in second.read_bytes())

        log = self.cwd / "rollout-test data.jsonl"
        log.write_text(
            '{"type":"session_meta","payload":{"id":"test","cwd":"/test/npx-fixture"}}\n'
            '{"type":"event_msg","timestamp":"2024-05-01T12:00:00Z",'
            '"payload":{"type":"user_message","message":"private-npx-prompt"}}\n',
            encoding="utf-8",
        )
        local = (*cli, "--no-local", "--year", "2024", log.name)
        output = Path("custom reports") / "local.html"
        self.assertIn(
            str(self.cwd / output), self.command(self.cwd, *local, "-o", output)
        )
        html = (self.cwd / output).read_bytes()
        self.assertTrue(b'"demo":false' in html and b"npx-fixture" in html)
        self.assertFalse(b"private-npx-prompt" in html)

        for option, name in (("--output", "old.html"), ("--export", "old.zip")):
            with self.subTest(option=option):
                existing = self.cwd / name
                existing.write_bytes(b"do not replace")
                error = self.command(self.cwd, *local, option, name, success=False)
                self.assertIn("已存在", error)
                self.assertEqual(existing.read_bytes(), b"do not replace")

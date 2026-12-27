"""Cursor scanner tests with a synthetic state.vscdb. No real Cursor data is read."""

import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import scan_cursor
from build import aggregate
from packs import clean_pack, export_file, read_packs

SECRET = "private-cursor-prompt-5e1f"
FOLDER = "private-cursor-folder-5e1f"


def bubble(kind, when, model=None, tokens=None, **extra):
    data = {"_v": 3, "type": kind, "createdAt": when, "text": SECRET, "richText": SECRET}
    if model:
        data["modelInfo"] = {"modelName": model}
    data["tokenCount"] = {"inputTokens": tokens[0], "outputTokens": tokens[1]} if tokens else {"inputTokens": 0, "outputTokens": 0}
    data.update(extra)
    return data


def make_home(root, *, with_headers=True):
    user = root / "User"
    (user / "globalStorage").mkdir(parents=True)
    space = user / "workspaceStorage" / "ws1"
    space.mkdir(parents=True)
    (space / "workspace.json").write_text(json.dumps({"folder": f"file:///home/someone/{FOLDER}"}))
    con = sqlite3.connect(user / "globalStorage" / "state.vscdb")
    con.execute("create table cursorDiskKV (key text unique on conflict replace, value blob)")
    con.execute("create table ItemTable (key text unique on conflict replace, value blob)")
    if with_headers:
        con.execute(
            "create table composerHeaders (composerId text primary key, workspaceId text, createdAt integer,"
            " lastUpdatedAt integer, isArchived integer, isSubagent integer, recency integer,"
            " checkpointAt integer, subagentTypeName text, value text)"
        )
        con.execute("insert into composerHeaders (composerId, workspaceId, isSubagent) values ('main', 'ws1', 0)")
        con.execute("insert into composerHeaders (composerId, workspaceId, isSubagent) values ('helper', 'ws1', 1)")

    def put(key, value):
        con.execute("insert into cursorDiskKV values (?, ?)", (key, json.dumps(value)))

    put("composerData:main", {"composerId": "main", "name": "Cursor title", "modelConfig": {"modelName": "auto"}})
    put("composerData:helper", {"composerId": "helper", "subagentInfo": {"parentComposerId": "main"}})
    put("composerData:inline", {
        "composerId": "inline",
        "workspaceIdentifier": {"id": "x", "uri": {"fsPath": f"/home/someone/{FOLDER}-two"}},
        "conversation": [
            bubble(1, "2024-03-01T01:00:00Z", "gpt-4o", bubbleId="i1"),
            bubble(2, "2024-03-01T01:00:05Z", tokens=[40, 4], bubbleId="i2"),
        ],
    })
    # 2023-12-31T16:30Z is 00:30 on 1 January at UTC+8.
    put("bubbleId:main:a", bubble(1, "2023-12-31T16:30:00Z", "claude-4-sonnet"))
    put("bubbleId:main:b", bubble(2, "2023-12-31T16:30:09Z", tokens=[1200, 80]))
    put("bubbleId:main:c", bubble(2, "2023-12-31T16:31:00Z", tokens=[300, 20]))
    put("bubbleId:main:d", bubble(1, "2024-02-02T06:00:00Z"))  # falls back to the composer router: unattributed
    put("bubbleId:main:e", bubble(1, "2024-02-02T06:01:00Z", "gpt-5", isSimulatedMsg=True))
    put("bubbleId:main:f", bubble(1, "2023-06-01T00:00:00Z", "gpt-5"))  # another year
    put("bubbleId:main:g", "not json{")
    put("bubbleId:helper:a", bubble(1, "2024-01-05T00:00:00Z", "gpt-5"))
    con.commit()
    con.close()
    return user


class CursorScanner(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        self.user = make_home(self.root)

    def tearDown(self):
        self.tmp.cleanup()

    def collect(self, home=None, **kw):
        return scan_cursor.collect(home or self.user, "Laptop", 2024, 8, **kw)

    def test_messages_models_and_usage(self):
        pack = self.collect()
        self.assertEqual(pack["product"], "Cursor")
        rows = {r["id"]: r for r in pack["rows"]}
        self.assertEqual(len(rows), 2, "subagent composers are excluded")
        main = rows[scan_cursor.digest("cursor:main")]
        self.assertEqual([m[:2] for m in main["msgs"]], [["010100", "claude-4-sonnet"], ["020214", "未知"]])
        self.assertEqual(list(main["days"].values()), [{"0101": [1500, 0, 100]}])
        self.assertEqual(main["bad"], 1)
        self.assertEqual(main["late"], ["01010030", ""])
        inline = rows[scan_cursor.digest("cursor:inline")]
        self.assertEqual([m[:2] for m in inline["msgs"]], [["030109", "gpt-4o"]])
        self.assertEqual(list(inline["days"].values()), [{"0301": [40, 0, 4]}])

    def test_names_are_opt_in_and_text_is_never_read(self):
        hidden = json.dumps(self.collect())
        self.assertNotIn(SECRET, hidden)
        self.assertNotIn(FOLDER, hidden)
        self.assertNotIn("Cursor title", hidden)
        shown = self.collect(show_names=True, session_names=True)
        names = {r["name"] for r in shown["rows"]}
        self.assertEqual(names, {FOLDER, FOLDER + "-two"})
        self.assertIn("Cursor title", {r.get("title") for r in shown["rows"]})
        self.assertNotIn(SECRET, json.dumps(shown))

    def test_accepts_database_path_and_missing_home(self):
        db = self.user / "globalStorage" / "state.vscdb"
        self.assertEqual(len(self.collect(db)["rows"]), 2)
        self.assertEqual(self.collect(self.root / "missing")["rows"], [])

    def test_without_header_table_uses_subagent_info(self):
        other = Path(self.tmp.name) / "old"
        user = make_home(other, with_headers=False)
        ids = {r["id"] for r in self.collect(user)["rows"]}
        self.assertNotIn(scan_cursor.digest("cursor:helper"), ids)

    def test_portable_round_trip_and_aggregate(self):
        pack = self.collect()
        target = self.root / "cursor.pack.json.gz"
        export_file(target, [pack])
        restored = read_packs(target, 2024, 8, False)
        self.assertEqual(restored[0]["product"], "Cursor")
        self.assertNotIn(SECRET, target.read_bytes().decode("latin-1"))
        usage, cache = {}, {}
        data = aggregate([clean_pack(pack, 2024, 8, False)], usage, cache)
        self.assertTrue(all(row[7] == "Cursor" for row in data))
        self.assertEqual(usage["cursor"][0], {"claude-4-sonnet": 1600})
        self.assertEqual(usage["codex"][0], {})
        self.assertEqual(cache["cursor"][0], {}, "Cursor has no cache counters")

    def test_cli_only_cursor(self):
        output = self.root / "report.html"
        env = {"HOME": str(self.root), "PATH": "/usr/bin:/bin"}
        args = [
            sys.executable, "-B", str(ROOT / "report.py"), "--year", "2024", "--offset", "8",
            "--only", "cursor", "--cursor-home", str(self.user), "-o", str(output),
        ]
        for flags in ([], ["--no-show-names"]):
            with self.subTest(flags=flags):
                result = subprocess.run(
                    [*args, *flags], capture_output=True, text=True, env=env, cwd=ROOT, check=False
                )
                self.assertEqual(result.returncode, 0, result.stderr)
                html = output.read_text(encoding="utf-8")
                self.assertIn('"Cursor"', html)
                self.assertNotIn(SECRET, html)
                self.assertNotIn("Cursor title", html)
                self.assertNotIn("/home/someone", html)
                self.assertEqual(FOLDER in html, not flags)


if __name__ == "__main__":
    unittest.main()

"""Synthetic DSH stores only. No installed DSH instance is needed."""

import hashlib
import json
import sqlite3
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import dsh_sqlite
import scan_dsh


def compressed(text):
    try:
        from compression import zstd
    except ImportError:
        try:
            import zstandard
        except ImportError:
            raise unittest.SkipTest("zstandard unavailable")
        return zstandard.ZstdCompressor(write_content_size=False).compress(
            text.encode()
        )
    return zstd.compress(text.encode())


class DshSQLite(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name) / "dsh #%"
        self.db = self.root / ".segments" / "sessions.sqlite"
        self.db.parent.mkdir(parents=True)
        self.header = {
            "id": "original",
            "version": 4,
            "createdAt": 42,
            "isSeeded": False,
        }

    def store(self):
        con = sqlite3.connect(self.db)
        self.addCleanup(con.close)
        # Model just the public read surface, including a fork's shared rows.
        con.executescript("""
            PRAGMA journal_mode=WAL;
            PRAGMA application_id=0x44535043;
            PRAGMA user_version=3;
            CREATE TABLE session_heads(session_id, header, inherited_count, head_segment_id, event_count);
            CREATE TABLE cold_segments(segment_id, archive, sha256, bytes);
            CREATE TABLE events(owner, seq, type, time, codec, data, surface_op, source_seqs, ignorable);
            CREATE VIEW session_events AS
              SELECT session_id, events.* FROM session_heads JOIN events
              ON owner = session_id OR (owner = 'original' AND seq < inherited_count);
        """)
        con.execute(
            "INSERT INTO session_heads VALUES ('original', ?, 0, 11, 1)",
            (json.dumps(self.header),),
        )
        return con

    def collect(self):
        return [
            (header, list(events)) for header, events in dsh_sqlite.sessions(self.root)
        ]

    def test_active_wal_and_shared_prefix(self):
        con = self.store()
        fork = dict(self.header, id="rewound", isSeeded=True, parentSession="original")
        con.execute(
            "INSERT INTO session_heads VALUES ('rewound', ?, 1, 22, 3)",
            (json.dumps(fork),),
        )
        con.executemany(
            "INSERT INTO events VALUES (?,?,?,?,?,?,?,?,?)",
            [
                (
                    "rewound",
                    2,
                    "user/message",
                    60,
                    0,
                    "{}",
                    '{"op":"replace"}',
                    "[0]",
                    1,
                ),
                ("original", 0, "user/message", 42, 0, "{}", "append", None, None),
                (
                    "rewound",
                    1,
                    "session/end-seed",
                    50,
                    0,
                    '{"inherited":true}',
                    None,
                    None,
                    None,
                ),
            ],
        )
        con.commit()

        def files():
            return {p.name: p.read_bytes() for p in self.db.parent.iterdir()}

        before = files()
        self.assertIn("sessions.sqlite-wal", before)
        (head, original), (child, events) = self.collect()
        self.assertEqual(files(), before)
        self.assertEqual(head, self.header)
        self.assertEqual(child, dict(fork, inheritedEventCount=1))
        self.assertEqual(
            original,
            [
                {
                    "seq": 0,
                    "type": "user/message",
                    "time": 42,
                    "data": {},
                    "surfaceOp": "append",
                }
            ],
        )
        self.assertEqual(events[0], original[0])
        self.assertEqual(events[1]["data"], {"inherited": True})
        self.assertEqual(
            events[2],
            {
                "seq": 2,
                "type": "user/message",
                "time": 60,
                "data": {},
                "surfaceOp": {"op": "replace"},
                "sourceEventSeqs": [0],
                "ignorable": True,
            },
        )

    def test_scan_prefers_migrated_session(self):
        con = self.store()
        message = {"id": "fresh", "source": {"kind": "user"}}
        con.execute(
            "INSERT INTO events VALUES ('original',0,'user/message',42,0,?,NULL,NULL,NULL)",
            (json.dumps(message),),
        )
        con.commit()
        # The SQLite migration leaves the original file on disk.
        old = [
            dict(self.header, type="session"),
            {
                "type": "user/message",
                "time": 43,
                "seq": 0,
                "data": dict(message, id="old"),
            },
        ]
        (self.root / "session.v4.jsonl").write_text(
            "".join(json.dumps(e) + "\n" for e in old)
        )
        (row,) = scan_dsh.collect(self.root, "Demo", 1970, 0)["rows"]
        self.assertEqual(len(row["msgs"]), 1)
        self.assertEqual(row["msgs"][0][2], scan_dsh.digest("dsh:original:user:fresh"))

    def test_v2_compressed_row_no_sidecars(self):
        con = self.store()
        con.execute("PRAGMA user_version=2")
        con.execute("DROP TABLE cold_segments")
        con.execute(
            "INSERT INTO events VALUES ('original',0,'assistant/message',45,1,?,NULL,NULL,NULL)",
            (compressed('{"model":"example"}'),),
        )
        con.commit()
        con.close()
        self.assertEqual(self.collect()[0][1][0]["data"], {"model": "example"})
        self.assertEqual(list(self.db.parent.iterdir()), [self.db])

    def test_cold_archive_and_integrity(self):
        con = self.store()
        archive = "1ca20bc5-f72b-4ee5-a421-b9b9e16d1a19"
        path = self.db.with_suffix(".sqlite.cold") / (archive + ".jsonl.zst")
        path.parent.mkdir()
        event = {"seq": 0, "time": 42, "type": "user/message", "data": {}}
        archive_header = dict(self.header, delegationDepth=0)
        blob = compressed(json.dumps(archive_header) + "\n" + json.dumps(event) + "\n")
        path.write_bytes(blob)
        con.execute(
            "INSERT INTO cold_segments VALUES (11,?,?,?)",
            (archive, hashlib.sha256(blob).hexdigest(), len(blob)),
        )
        con.execute(
            "INSERT INTO events VALUES ('original',0,'user/message',42,254,x'',NULL,NULL,NULL)"
        )
        con.commit()
        self.assertEqual(self.collect(), [(self.header, [event])])
        target = path.rename(self.root / "outside")
        path.symlink_to(target)
        with self.assertRaises(ValueError):
            self.collect()
        path.unlink()
        path.write_bytes(b"!" * len(blob))
        with self.assertRaises(ValueError) as error:
            self.collect()
        self.assertNotIn(str(self.root), str(error.exception))

    def test_unreadable_event(self):
        con = self.store()
        con.execute(
            "INSERT INTO events VALUES ('original',0,'storage/unreadable',42,255,x'',NULL,NULL,NULL)"
        )
        con.commit()
        with self.assertRaises(ValueError):
            self.collect()

    def test_missing_and_linked_databases(self):
        self.assertEqual(self.collect(), [])
        self.assertFalse(self.db.exists())
        con = self.store()
        con.commit()
        con.close()
        linked = self.root.parent / "alias"
        linked.symlink_to(self.root, target_is_directory=True)
        self.assertEqual(list(dsh_sqlite.sessions(linked)), [])
        wal = self.db.with_name(self.db.name + "-wal")
        wal.symlink_to(self.db)
        self.assertEqual(self.collect(), [])
        wal.unlink()
        outside = self.db.rename(self.root / "other")
        self.db.symlink_to(outside)
        self.assertEqual(self.collect(), [])

    def test_wrong_application_or_retired_schema(self):
        con = self.store()
        con.commit()
        for pragma in ("user_version=1", "user_version=3; PRAGMA application_id=42"):
            con.executescript("PRAGMA " + pragma)
            with self.assertRaises(ValueError) as error:
                self.collect()
            self.assertNotIn(str(self.root), str(error.exception))


if __name__ == "__main__":
    unittest.main()

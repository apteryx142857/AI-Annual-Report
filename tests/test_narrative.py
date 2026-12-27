"""The default report path must never invoke a context reader or remote model."""

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from build import night_story, render
from demo import STUDIOS, demo
from packs import clean_pack


class OfflineTests(unittest.TestCase):
    def test_night(self):
        pack = {
            "product": "Codex",
            "rows": [
                {"name": "example", "late": [stamp, ""]}
                for stamp in ("02142359", "03050000", "06070601")
            ],
        }
        self.assertEqual(night_story([pack])["time"], "06:01")
        self.assertNotIn("topic", night_story([pack]))

    def test_offline(self):
        with (
            tempfile.TemporaryDirectory() as folder,
            patch("socket.socket.connect", side_effect=AssertionError),
            patch.dict("sys.modules", {"letter_context": None}),
        ):
            packs = [clean_pack(p, 2024, 8, False) for p in demo(2024, 8)]
            output = Path(folder) / "offline.html"
            render(packs, output)
            text = output.read_text(encoding="utf-8")
            self.assertIn('"letter":""', text)
            for projects, _ in STUDIOS.values():
                for project in projects:
                    self.assertFalse(project in text, project)

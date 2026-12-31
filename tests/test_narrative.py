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
            patch("build.read_quotes", side_effect=AssertionError),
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

    def test_render_rejects_quotes_outside_personal_letter(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            letter, quotes = root / "letter.txt", root / "quotes.txt"
            letter.write_text("你好！\n模拟正文。\nGPT", encoding="utf-8")
            quotes.write_text("一\n二\n三", encoding="utf-8")
            report = root / "report.html"
            for synthetic, note, output in (
                (True, letter, report),
                (False, None, report),
                (False, letter, root / "export.zip"),
                (False, letter, quotes),
            ):
                with (
                    self.subTest(output=output, note=note),
                    self.assertRaises(ValueError),
                ):
                    render(
                        [{"synthetic": synthetic}],
                        output,
                        letter=note,
                        quotes=quotes,
                    )
            self.assertFalse(report.exists())
            self.assertEqual(quotes.read_text(encoding="utf-8"), "一\n二\n三")

    def test_letter_cannot_double_as_quotes(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            letter = root / "letter.txt"
            letter.write_text("你好！\n模拟正文。\nGPT", encoding="utf-8")
            alias = root / "alias.txt"
            alias.hardlink_to(letter)
            report = root / "report.html"
            for quotes in (letter, alias):
                with self.subTest(quotes=quotes), self.assertRaisesRegex(
                    ValueError, "不同文件"
                ):
                    render([{}], report, letter=letter, quotes=quotes)
            self.assertFalse(report.exists())

    def test_old_template_cannot_embed_invisible_quotes(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            letter, quotes = root / "letter.txt", root / "quotes.txt"
            letter.write_text("你好！\n模拟正文。\nGPT", encoding="utf-8")
            quotes.write_text("一\n二\n三", encoding="utf-8")
            report = root / "report.html"
            old_template = "const [modelCache, night, report]=__DATA__;"
            with (
                patch.object(Path, "read_text", return_value=old_template),
                self.assertRaisesRegex(ValueError, "模板"),
            ):
                render([{}], report, letter=letter, quotes=quotes)
            self.assertFalse(report.exists())

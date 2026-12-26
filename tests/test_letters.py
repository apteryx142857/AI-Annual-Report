"""A personal letter must be explicitly imported as plain text."""

import tempfile
import unittest
from pathlib import Path

from narrative import read_letter


class LetterTests(unittest.TestCase):
    def test_default_is_empty(self):
        self.assertEqual(read_letter(None), "")

    def test_letter_format(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "note.txt"
            for value in (
                "",
                "not a letter",
                "Hi\nHello\nunknown",
                "A" * 32769,
                "Hi\n\0\nGPT",
            ):
                with self.subTest(size=len(value)):
                    path.write_text(value, encoding="utf-8")
                    with self.assertRaises(ValueError):
                        read_letter(path)
            path.write_text("你好！\n合成测试正文。\nClaude", encoding="utf-8")
            self.assertEqual(read_letter(path), "你好！\n\n合成测试正文。\n\nClaude")

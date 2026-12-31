"""A personal letter must be explicitly imported as plain text."""

import tempfile
import unittest
from pathlib import Path

from narrative import read_letter, read_quotes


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


class QuoteTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "quotes.txt"

    def test_three_plain_lines(self):
        lines = ["3.14 和 3.9 哪个大？", 'a < b & "c"', "字" * 48]
        self.path.write_bytes(("\ufeff" + "\r\n".join(lines) + "\r\n").encode())
        self.assertEqual(read_quotes(self.path), lines)

    def test_invalid_content(self):
        for text in (
            "",
            "一\n二",
            "一\n二\n三\n四",
            "一\n\n三",
            "一\n二\n三\n\n",
            "一\n 二 \n二",
            "一\n二\n" + "字" * 49,
            "一\n二\n\t三",
            "一\n二\n三\x00",
            "一\n二\n三\u202e",
            "一\n二\n- 三",
            "一\n二\n3. 三",
            "一\n二\n**三**",
            "一\n二\n<script>alert(3)</script>",
            "一\n二\n见 https://example.org",
            "一\n二\n[链接](page)",
        ):
            with self.subTest(text=text):
                self.path.write_text(text, encoding="utf-8")
                with self.assertRaises(ValueError):
                    read_quotes(self.path)

    def test_only_regular_utf8_text(self):
        self.path.write_bytes(b"a\nb\n\xff")
        with self.assertRaises(ValueError):
            read_quotes(self.path)
        other = self.path.with_suffix(".md")
        other.write_text("a\nb\nc", encoding="utf-8")
        link = self.path.with_name("link.txt")
        link.symlink_to(other)
        for path in (self.path.with_name("missing.txt"), other, link):
            with self.subTest(path=path), self.assertRaises(ValueError):
                read_quotes(path)

"""All fixtures are synthetic. No machine-local histories are required."""

import gzip
import io
import shutil
import stat
import subprocess
import tarfile
import tempfile
import unittest
import warnings
import zipfile
from pathlib import Path
from unittest.mock import patch

from archives import ArchiveError, open_sources

LOG = "rollout-example.jsonl"
OTHER = "rollout-old.jsonl.zst"
PACK = "desktop.pack.json.gz"


class SourcesTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)

    def make_zip(self, *names):
        path = self.root / "test.zip"
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
            for name in names:
                archive.writestr(name, b"{}\n")
        return path

    def test_local(self):
        home = self.root / ".codex"
        folder = home / "sessions" / "2026"
        folder.mkdir(parents=True)
        log = folder / LOG
        log.write_bytes(b"{}\n")
        for source, expected in [
            (self.root, home),
            (home, home),
            (log, log),
            (folder, log),
        ]:
            with self.subTest(source=source), open_sources(source) as sources:
                self.assertEqual(sources, [expected])
        for suffix in (".pack.json", ".pack.json.gz", ".annual.json.gz"):
            pack = self.root / ("test" + suffix)
            pack.write_bytes(gzip.compress(b"{}") if suffix.endswith(".gz") else b"{}")
            with self.subTest(suffix=suffix), open_sources(pack) as sources:
                self.assertEqual(sources, [pack])

    def test_zip_selects_only_sources_and_cleans_up(self):
        archive = self.make_zip(
            "desktop/.codex/sessions/2026/01/" + LOG,
            "desktop/.codex/archived_sessions/" + OTHER,
            "desktop/.codex/auth.json",
            "desktop/.codex/config.toml",
            "laptop/sessions/" + LOG,
            "keys.txt",
            "nested.tar.gz",
            "__MACOSX/" + LOG,
            ".hidden/" + LOG,
            PACK,
        )
        with open_sources(archive) as paths:
            self.assertEqual(len(paths), 3)
            home, second, pack = paths
            self.assertEqual(pack.name, PACK)
            self.assertEqual(next((home / "sessions").rglob(LOG)).read_bytes(), b"{}\n")
            self.assertTrue(next((home / "archived_sessions").rglob(OTHER)).is_file())
            self.assertTrue(next((second / "sessions").rglob(LOG)).is_file())
            temp = home.parent
            self.assertCountEqual(
                [f.name for f in temp.rglob("*") if f.is_file()],
                [LOG, LOG, OTHER, PACK],
            )
        self.assertFalse(temp.exists())

    def test_tar(self):
        for suffix in [".tar", ".tgz", ".tar.gz"]:
            path = self.root / ("test" + suffix)
            with tarfile.open(path, "w" if suffix == ".tar" else "w:gz") as tar:
                for name in ["./2026/01/" + LOG, "./2026/02/" + OTHER, "./auth.json"]:
                    item = tarfile.TarInfo(name)
                    item.size = 2
                    tar.addfile(item, io.BytesIO(b"{}"))
            with self.subTest(suffix=suffix), open_sources(path) as paths:
                self.assertEqual(len(paths), 1)
                self.assertCountEqual(
                    [f.name for f in paths[0].rglob("*") if f.is_file()], [LOG, OTHER]
                )

    def test_7z(self):
        exe = shutil.which("7zz") or shutil.which("7z")
        bsdtar = shutil.which("bsdtar")
        if not exe and not bsdtar:
            self.skipTest("创建 7z 测试包需要 7z、7zz 或 bsdtar")
        path = self.root / "example.7z"
        folder = self.root / "sessions"
        folder.mkdir()
        payload = b"{}\n" * 100_000
        (folder / LOG).write_bytes(payload)
        (folder / "auth.json").write_bytes(b"{}")
        args = (
            [exe, "a", "-t7z", path.name, "sessions"]
            if exe
            else [bsdtar, "--format=7zip", "-cf", path.name, "sessions"]
        )
        subprocess.run(args, cwd=self.root, check=True, capture_output=True)
        with open_sources(path) as paths:
            self.assertEqual(len(paths), 1)
            files = [f for f in paths[0].rglob("*") if f.is_file()]
            self.assertEqual([f.name for f in files], [LOG])
            self.assertEqual(files[0].read_bytes(), payload)

    def test_invalid_names_and_duplicate_files(self):
        for name in ["../", "a/../../", "/abs/", "C:/", "..\\", "foo:bar/"]:
            with (
                self.subTest(name=name),
                self.assertRaises(ArchiveError),
                open_sources(self.make_zip(name + LOG)),
            ):
                self.fail("不应接受路径穿越")
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", UserWarning)
            duplicate = self.make_zip(LOG, LOG)
        with self.assertRaises(ArchiveError), open_sources(duplicate):
            self.fail("不应接受重名文件")

    def test_links(self):
        link = zipfile.ZipInfo(LOG)
        link.create_system = 3
        link.external_attr = (stat.S_IFLNK | 0o777) << 16
        with self.assertRaises(ArchiveError), open_sources(self.make_zip(link)):
            self.fail("不应接受 ZIP 链接")
        for kind in [tarfile.SYMTYPE, tarfile.LNKTYPE]:
            path = self.root / "link.tar"
            with tarfile.open(path, "w") as tar:
                item = tarfile.TarInfo(LOG)
                item.type = kind
                item.linkname = "data"
                tar.addfile(item)
            with (
                self.subTest(kind=kind),
                self.assertRaises(ArchiveError),
                open_sources(path),
            ):
                self.fail("不应接受 TAR 链接")

    def test_unsupported_or_incomplete(self):
        for path in [self.make_zip("auth.json", "some.zip"), self.root / "empty.tar"]:
            if not path.exists():
                path.write_bytes(b"wrong")
            with (
                self.subTest(suffix=path.suffix),
                self.assertRaises(ArchiveError),
                open_sources(path),
            ):
                self.fail("不应接受不含日志的压缩包")

    def test_limits(self):
        path = self.make_zip(LOG, OTHER)
        for name, limit in [("MAX_ENTRIES", 1), ("MAX_MEMBER_BYTES", 2)]:
            with (
                self.subTest(limit=name),
                patch("archives." + name, limit),
                self.assertRaises(ArchiveError),
                open_sources(path),
            ):
                self.fail("不应接受超出上限的归档")
        with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
            archive.writestr(LOG, b"a" * 9000)
            archive.writestr(OTHER, b"b" * 9000)
        with (
            patch("archives.MAX_TOTAL_BYTES", 10000),
            self.assertRaises(ArchiveError),
            open_sources(path),
        ):
            self.fail("应限制总解压大小")


if __name__ == "__main__":
    unittest.main()

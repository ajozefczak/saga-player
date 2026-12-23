import hashlib
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from saga import updates


class Updates(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.archive = self.root / "download.zip"
        self.head = "a" * 40

    def bundle(self, extra=None):
        with zipfile.ZipFile(self.archive, "w") as out:
            for name in ("Saga.exe", "Run-Saga.cmd", "_internal/web/index.html"):
                out.writestr("Saga/" + name, b"example")
            out.writestr("Saga/revision.txt", self.head + "\r\n")
            if extra:
                out.writestr(extra, b"bad")
        data = self.archive.read_bytes()
        return {"size_in_bytes": len(data), "digest": "sha256:" + hashlib.sha256(data).hexdigest()}

    def test_extract_verified_bundle(self):
        updates.unpack(self.archive, self.root, self.head, self.bundle())
        self.assertTrue((self.root / "Saga/_internal/web/index.html").exists())

    def test_archive_cannot_escape_staging(self):
        with self.assertRaises(updates.UpdateError):
            updates.unpack(self.archive, self.root, self.head, self.bundle("Saga/../outside"))
        self.assertFalse((self.root / "outside").exists())

    def test_bad_digest_and_wrong_revision(self):
        asset = self.bundle()
        with self.assertRaises(updates.UpdateError):
            updates.unpack(self.archive, self.root, self.head, dict(asset, digest="bad"))
        with self.assertRaises(updates.UpdateError):
            updates.unpack(self.archive, self.root, "b" * 40, asset)

    @patch("saga.updates.github")
    def test_current_or_failed_build_never_downloads(self, api):
        api.return_value = {"sha": self.head}
        self.assertEqual(updates.candidate(self.head), (self.head, None))
        run = dict(head_sha=self.head, head_branch="main", event="push", status="completed",
                   head_repository={"full_name": updates.REPO}, conclusion="failure")
        api.side_effect = [{"sha": self.head}, {"workflow_runs": [run]}]
        with self.assertRaises(updates.UpdateError):
            updates.candidate("")
        self.assertEqual(api.call_count, 3)

    @patch("saga.updates.github")
    def test_only_successful_main_build(self, api):
        run = dict(id=45, head_sha=self.head, head_branch="main", event="push", status="completed",
                   head_repository={"full_name": updates.REPO}, conclusion="success")
        asset = dict(self.bundle(), id=23, name="Saga-Windows", expired=False)
        api.side_effect = [{"sha": self.head}, {"workflow_runs": [dict(run, head_branch="other"), run]},
                           {"artifacts": [asset]}]
        self.assertEqual(updates.candidate(""), (self.head, asset))

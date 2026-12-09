"""Backend regression tests. Run: python -m unittest discover -s tests (APPDATA is sandboxed)."""
import json
import os
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
_sandbox = tempfile.mkdtemp(prefix="saga-test-")
os.environ["APPDATA"] = _sandbox          # keep tests away from the real user data
sys.path.insert(0, str(ROOT))

from saga import config, server, tagging, ytdl  # noqa: E402


def silent_audio(path: Path, codec_args: list[str]) -> None:
    subprocess.run([ytdl.ffmpeg_path(), "-y", "-loglevel", "error", "-f", "lavfi", "-i", "anullsrc=r=44100:cl=mono",
                    "-t", "1", *codec_args, str(path)], check=True)


class TaggingTests(unittest.TestCase):
    def test_clean_title_removes_noise(self):
        self.assertEqual(tagging.clean_title("Song (Official Video) | Label"), "Song")
        self.assertEqual(tagging.clean_title("Song [Lyrics] (feat. X)"), "Song (feat. X)")

    def test_guess_from_dash_title(self):
        meta = tagging.guess_metadata({"title": "Wardruna - Helvegen (Official Music Video)", "uploader": "Wardruna"})
        self.assertEqual((meta["artist"], meta["title"]), ("Wardruna", "Helvegen"))

    def test_guess_prefers_structured_fields(self):
        meta = tagging.guess_metadata({"title": "x", "track": "Norupo", "artist": "Heilung", "album": "Ofnir",
                                       "release_year": 2015, "uploader": "Heilung - Topic"})
        self.assertEqual((meta["title"], meta["artist"], meta["album"], meta["year"]), ("Norupo", "Heilung", "Ofnir", "2015"))

    def test_topic_uploader_fallback(self):
        meta = tagging.guess_metadata({"title": "Lyfjaberg", "uploader": "Wardruna - Topic"})
        self.assertEqual(meta["artist"], "Wardruna")

    def test_safe_name(self):
        self.assertEqual(tagging.safe_name('A/B:C*?"'), "A_B_C___")
        self.assertEqual(tagging.safe_name("..."), "Unknown")

    def test_best_match_requires_similarity(self):
        cands = [{"title": "Helvegen", "artist": "Wardruna"}, {"title": "Other", "artist": "Someone"}]
        self.assertEqual(tagging.best_match(cands, "Wardruna", "Helvegen")["title"], "Helvegen")
        self.assertIsNone(tagging.best_match(cands, "Nobody", "Unrelated song"))

    def test_cover_rejects_plain_http(self):
        with self.assertRaises(ValueError):
            tagging.download_bytes("http://example.com/a.jpg")

    def test_write_tags_roundtrip(self):
        from mutagen import File
        meta = {"title": "T", "artist": "A", "album": "Al", "albumArtist": "A", "year": "2020", "genre": "Folk", "track": "3/12"}
        jpeg = b"\xff\xd8\xff\xe0" + b"0" * 32
        with tempfile.TemporaryDirectory() as tmp:
            for name, args in (("a.mp3", ["-c:a", "libmp3lame"]), ("a.m4a", ["-c:a", "aac"]),
                               ("a.flac", ["-c:a", "flac"]), ("a.opus", ["-c:a", "libopus"])):
                path = Path(tmp) / name
                silent_audio(path, args)
                tagging.write_tags(path, meta, jpeg)
                easy = File(path, easy=True)
                self.assertEqual(easy["title"], ["T"], name)
                self.assertEqual(easy["artist"], ["A"], name)
                self.assertEqual(easy["album"], ["Al"], name)


class ConfigTests(unittest.TestCase):
    def test_validation(self):
        with self.assertRaises(ValueError):
            config.update({"audio_format": "exe"})
        with self.assertRaises(ValueError):
            config.update({"music_dir": "  "})
        self.assertEqual(config.update({"audio_quality": 192})["audio_quality"], "192")
        self.assertNotIn("evil", config.update({"evil": 1}))

    def test_url_validation(self):
        self.assertTrue(ytdl.validate_url("https://youtu.be/abc"))
        for bad in ("file:///etc/passwd", "https://evil.example/watch?v=1", "ftp://youtube.com/x", ""):
            with self.assertRaises(ValueError):
                ytdl.validate_url(bad)


class ServerTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.httpd = server.create_server()
        cls.port = cls.httpd.server_port
        cls.token = cls.httpd.saga_token
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()

    def call(self, path, body=None, token=True, host=None):
        headers = {"Content-Type": "application/json"}
        if token:
            headers["X-Saga-Token"] = self.token
        if host:
            headers["Host"] = host
        req = urllib.request.Request(f"http://127.0.0.1:{self.port}{path}", headers=headers,
                                     data=None if body is None else json.dumps(body).encode())
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, r.read().decode()
        except urllib.error.HTTPError as e:
            return e.code, e.read().decode()

    def test_index_gets_token(self):
        status, html = self.call("/")
        self.assertEqual(status, 200)
        self.assertIn(self.token, html)

    def test_api_requires_token_and_host(self):
        self.assertEqual(self.call("/api/status", token=False)[0], 401)
        self.assertEqual(self.call("/api/status", host="evil.example")[0], 403)
        self.assertEqual(self.call("/api/status")[0], 200)

    def test_bad_requests(self):
        self.assertEqual(self.call("/api/yt/info", {"url": "https://evil.example/x"})[0], 400)
        self.assertEqual(self.call("/api/yt/download", {"items": []})[0], 400)
        self.assertEqual(self.call("/api/nope")[0], 404)

    def test_second_instance_gets_its_own_port(self):
        other = server.create_server()
        try:
            self.assertNotEqual(other.server_port, self.port)
        finally:
            other.server_close()

    def test_static_assets(self):
        self.assertEqual(self.call("/app.js")[0], 200)


if __name__ == "__main__":
    unittest.main()

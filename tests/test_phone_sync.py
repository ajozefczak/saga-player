import http.client
import json
import threading
import time
import unittest
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from saga import phone_sync
from saga.tv_remote import Remote

SONG = "a" * 32
OTHER = "b" * 32
USER = "c" * 32
TOKEN = "secret-token"
AUDIO = bytes(range(256)) * 1200


class Jellyfin(BaseHTTPRequestHandler):
    calls = []

    def log_message(self, *_):
        pass

    def reply(self, body, status=200, **headers):
        self.send_response(status)
        for key, value in headers.items():
            self.send_header(key.replace("_", "-"), value)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.calls.append((self.command, self.path, self.headers.get("Authorization", "")))
        path = self.path.split("?")[0]
        if TOKEN not in self.headers.get("Authorization", ""):
            return self.reply(b"", 401)
        if path == f"/jf/Users/{USER}/Items" and "Playlist" in self.path:
            return self.reply(json.dumps({"Items": [{"Id": OTHER, "Name": "Road"}]}).encode())
        if path == f"/jf/Playlists/{OTHER}/Items":
            return self.reply(json.dumps({"Items": [{"Id": SONG, "Type": "Audio"}, {"Id": OTHER, "Type": "Video"}]}).encode())
        if path == f"/jf/Users/{USER}/Items":
            return self.reply(json.dumps({"TotalRecordCount": 1, "Items": [{
                "Id": SONG, "Name": "Ember", "Artists": ["A", "B"], "AlbumArtist": "A", "Album": "Saga", "AlbumId": OTHER,
                "AlbumPrimaryImageTag": "x", "IndexNumber": 2, "RunTimeTicks": 1200000000, "UserData": {"IsFavorite": True},
                "MediaSources": [{"Size": len(AUDIO), "MediaStreams": [{"Type": "Audio", "Codec": "alac"}]}]}]}).encode())
        if path == f"/jf/Audio/{SONG}/stream":
            start = self.headers.get("Range")
            if start:
                n = int(start[6:-1])
                return self.reply(AUDIO[n:], 206, Content_Range=f"bytes {n}-{len(AUDIO) - 1}/{len(AUDIO)}", Content_Type="audio/flac")
            return self.reply(AUDIO, Content_Type="audio/flac")
        self.reply(b"", 404)

    def do_POST(self):
        self.calls.append((self.command, self.path, ""))
        self.reply(b"{}")

    do_DELETE = do_POST


def serve(handler):
    server = ThreadingHTTPServer(("127.0.0.1", 0), handler)
    server.daemon_threads = True
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


class PhoneSync(unittest.TestCase):
    def setUp(self):
        Jellyfin.calls = []
        self.jellyfin = serve(Jellyfin)
        self.remote = s = serve(Remote)
        s.address = "127.0.0.1:%s" % s.server_port
        s.code, s.failures, s.queue, s.music, s.state = "12345678", 0, deque(), True, {}
        s.stopped, s.synced, s.deadline = False, 0, time.monotonic() + 15
        s.library = phone_sync.Library(f"http://127.0.0.1:{self.jellyfin.server_port}/jf/", USER, TOKEN)
        for server in (self.jellyfin, s):
            self.addCleanup(server.server_close)
            self.addCleanup(server.shutdown)

    def ask(self, path, method="GET", code="12345678", **headers):
        c = http.client.HTTPConnection("127.0.0.1", self.remote.server_port, timeout=5)
        self.addCleanup(c.close)
        c.request(method, path, headers={"X-Pair": code, "Origin": "http://" + self.remote.address, **headers})
        r = c.getresponse()
        return r.status, r.read(), r

    def test_library_and_playlists_never_leak_the_token(self):
        status, body, _ = self.ask("/sync/tracks/0")
        self.assertEqual(status, 200)
        self.assertNotIn(TOKEN.encode(), body)
        data = json.loads(body)
        self.assertEqual((data["total"], data["next"]), (1, 1))
        song = data["items"][0]
        self.assertEqual((song["artists"], song["albumArtist"], song["image"], song["ms"]), (["A", "B"], "A", OTHER, 120000))
        self.assertTrue(song["convert"] and song["favorite"])
        self.assertEqual(json.loads(self.ask("/sync/playlists")[1])["items"], [{"id": OTHER, "name": "Road", "items": [SONG]}])

    def test_audio_resumes_and_keeps_the_listener_open(self):
        self.remote.deadline = 0
        self.assertEqual(self.ask("/sync/audio/" + SONG)[1], AUDIO)
        self.assertGreater(self.remote.deadline, time.monotonic())
        status, body, r = self.ask("/sync/audio/" + SONG, Range="bytes=1000-")
        self.assertEqual((status, body), (206, AUDIO[1000:]))
        self.assertTrue(r.getheader("Content-Range").startswith("bytes 1000-"))

    def test_requires_code_permission_and_valid_ids(self):
        self.assertEqual(self.ask("/sync/tracks/0", code="00000000")[0], 403)
        self.assertEqual(self.ask("/sync/audio/..%2f..")[0], 404)
        self.assertEqual(self.ask("/sync/audio/" + OTHER)[0], 404)
        self.assertEqual(self.ask("/sync/favorite/" + SONG, "POST", Origin="http://example.com")[0], 403)
        self.remote.library = None
        self.assertEqual(self.ask("/sync/tracks/0")[0], 404)
        self.assertEqual(Jellyfin.calls, [("GET", f"/jf/Audio/{OTHER}/stream?static=true", self.auth())])

    def auth(self):
        return phone_sync.Library(f"http://127.0.0.1:{self.jellyfin.server_port}/jf", USER, TOKEN).auth

    def test_favorites_both_ways(self):
        self.assertEqual(self.ask("/sync/favorite/" + SONG, "POST")[0], 204)
        self.assertEqual(self.ask("/sync/unfavorite/" + SONG, "POST")[0], 204)
        path = f"/jf/Users/{USER}/FavoriteItems/{SONG}"
        self.assertEqual([c[:2] for c in Jellyfin.calls], [("POST", path), ("DELETE", path)])

    def test_stop_ends_sync(self):
        self.remote.stopped = True
        with self.assertRaises((http.client.HTTPException, OSError)):
            self.ask("/sync/tracks/0")

    def test_rejects_a_missing_sign_in(self):
        for args in (("ftp://x", USER, TOKEN), ("http://x", "../a", TOKEN), ("http://x", USER, 'to"ken-123'), ("", "", "")):
            with self.assertRaises(ValueError):
                phone_sync.Library(*args)


if __name__ == "__main__":
    unittest.main()

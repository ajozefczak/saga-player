import unittest
from collections import deque
from io import BytesIO
from types import SimpleNamespace
from unittest.mock import Mock
from saga.tv_remote import Remote


class Pairing(unittest.TestCase):
    def setUp(self):
        self.server = SimpleNamespace(address="192.168.1.1:8080", code="03124125", failures=0, queue=deque())

    def send(self, code, cmd, origin="http://192.168.1.1:8080"):
        handler = Remote.__new__(Remote)
        handler.headers = {"Host": self.server.address, "X-Pair": code, "Content-Length": str(len(cmd)), "Origin": origin}
        handler.path = "/"
        handler.server = self.server
        handler.wfile = self.output = BytesIO()
        handler.send_header = Mock()
        handler.rfile = BytesIO(cmd.encode())
        handler.send_error = handler.send_response = Mock()
        handler.end_headers = Mock()
        handler.do_POST()
        return handler.send_response.call_args.args[0]

    def test_only_paired_tv_commands(self):
        self.assertEqual(self.send("00000000", "next"), 403)
        self.assertEqual(self.send(self.server.code, "next", "https://example.com"), 403)
        self.assertEqual(self.send(self.server.code, "quit"), 400)
        self.assertFalse(self.server.queue)
        self.assertEqual(self.send(self.server.code, "next"), 204)
        self.assertEqual(self.server.queue.popleft(), "next")

    def test_ten_wrong_codes_require_repairing(self):
        for _ in range(10):
            self.send("bad", "prev")
        self.assertEqual(self.send(self.server.code, "prev"), 403)

    def test_mobile_commands_are_scoped_and_bounded(self):
        pin = self.server.code
        self.assertEqual(self.send(pin, 'volume:10'), 400)
        self.server.music = True
        self.server.state = {'title':'Song'}
        self.assertEqual(self.send(pin, 'volume:100'), 204)
        self.assertEqual(self.send(pin, 'seek:101'), 400)
        self.assertEqual(self.send(pin, 'retro'), 400)
        self.assertEqual(self.send('00000000', 'status'), 403)
        self.assertEqual(self.send(pin, 'status'), 200)
        self.assertIn(b'Song', self.output.getvalue())
        self.assertEqual(list(self.server.queue), ['volume:100'])

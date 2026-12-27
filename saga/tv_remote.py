"""Short-lived remote for a paired phone. Never serves the local Saga app, Jellyfin URLs or the Jellyfin token.

Commands are always available. Music sync (/sync/...) only answers when the user allowed it for this pairing."""
import ipaddress
import json
import re
import secrets
import socket
import threading
import time
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from .phone_sync import ID, Library, SyncError

PAGE = b"""<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Saga TV</title><style>body{background:#121617;color:#fff;text-align:center;font:18px system-ui}
button,input{font:inherit;background:#253327;color:#d4efa3;border:0;border-radius:20px;margin:6px;padding:20px;width:42%}</style>
<h1>Saga TV</h1><input placeholder="Pairing code" inputmode="numeric" type="password"><p>Enter the code shown on TV</p>
<button id="prev">CH -</button><button id="next">CH +</button><button id="pause">Play / Pause</button>
<button id="live">Live</button><button id="start">From start</button><button id="retro">Retro</button>
<script>document.onclick=async e=>{if(!e.target.id)return;
const status=document.querySelector('p');try{const r=await fetch('/',{method:'POST',headers:{'X-Pair':document.querySelector('input').value},body:e.target.id});
status.textContent=r.ok?'Sent':'Check pairing code or reconnect'}catch{status.textContent='TV unavailable'}}</script>"""


class Remote(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def setup(self):
        super().setup()
        self.connection.settimeout(4)

    def _paired(self):
        s = self.server
        key = self.headers.get('X-Pair', '')
        if s.failures >= 10 or not key.isascii() or not secrets.compare_digest(key, s.code):
            s.failures += 1
            return False
        return True

    def _touch(self):
        """Keep the listener open during a transfer, unless the user stopped it."""
        s = self.server
        if s.stopped:
            raise ConnectionAbortedError
        now = time.monotonic()
        s.synced = now
        s.deadline = max(s.deadline, now + 30)

    def _reply(self, payload):
        body = json.dumps(payload).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _relay(self, source):
        with source:
            self.send_response(source.status)
            self.send_header('Cache-Control', 'no-store')
            for name in ('Content-Type', 'Content-Length', 'Content-Range'):
                if source.headers.get(name):
                    self.send_header(name, source.headers[name])
            self.end_headers()
            while chunk := source.read(1 << 16):
                self._touch()
                self.wfile.write(chunk)

    def _sync(self):
        s = self.server
        if self.headers.get('Host') != s.address or not self._paired():
            return self.send_error(403)
        if not s.library:
            return self.send_error(404)
        self.connection.settimeout(60)
        started = False
        try:
            self._touch()
            kind, _, value = self.path[len('/sync/'):].partition('/')
            if kind == 'tracks' and re.fullmatch(r'[0-9]{1,7}', value):
                return self._reply(s.library.tracks(int(value)))
            if kind == 'playlists' and not value:
                return self._reply(s.library.playlists())
            if not ID.fullmatch(value):
                return self.send_error(404)
            if kind in ('audio', 'convert'):
                wanted = self.headers.get('Range', '')
                source = s.library.audio(value, kind == 'convert', wanted if re.fullmatch(r'bytes=[0-9]{1,15}-', wanted) else '')
            elif kind == 'image':
                source = s.library.image(value)
            else:
                return self.send_error(404)
            started = True
            self._relay(source)
        except SyncError as exc:
            if not started:
                self.send_error(exc.status)
        except OSError:
            # Phone went away, sync was stopped or Jellyfin broke off: closing early tells the phone.
            self.close_connection = True

    def _favorite(self):
        s = self.server
        if self.headers.get('Host') != s.address or self.headers.get('Origin') != 'http://' + s.address or not self._paired():
            return self.send_error(403)
        _, _, state, item = self.path.split('/', 3)
        if not s.library or state not in ('favorite', 'unfavorite') or not ID.fullmatch(item):
            return self.send_error(404)
        try:
            self._touch()
            s.library.favorite(item, state == 'favorite')
        except SyncError as exc:
            return self.send_error(exc.status)
        except OSError:
            self.close_connection = True
            return
        self.send_response(204)
        self.end_headers()

    def do_GET(self):
        if self.path.startswith('/sync/'):
            return self._sync()
        if self.path != '/' or self.headers.get('Host') != self.server.address:
            return self.send_error(404)
        self.send_response(200)
        self.send_header('Content-Type', 'text/html; charset=utf-8')
        self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Frame-Options', 'DENY')
        self.end_headers()
        self.wfile.write(PAGE)

    def do_POST(self):
        s = self.server
        if self.path.startswith('/sync/'):
            return self._favorite()
        if self.path != '/' or self.headers.get('Host') != s.address or self.headers.get('Origin') != 'http://' + s.address:
            return self.send_error(403)
        if not re.fullmatch(r'[1-9]|1[0-2]', self.headers.get('Content-Length', '')):
            return self.send_error(400)
        if not self._paired():
            return self.send_error(403)
        cmd = self.rfile.read(int(self.headers['Content-Length'])).decode('ascii', 'ignore')
        music = getattr(s, 'music', False)
        if cmd == 'status':
            return self._reply(dict(s.state, mode='music' if music else 'tv', sync=bool(getattr(s, 'library', None))))
        if music:
            if not re.fullmatch(r'next|prev|pause|shuffle|repeat|(?:seek|volume):(?:[0-9]{1,2}|100)', cmd):
                return self.send_error(400)
        elif cmd not in ('next','prev','pause','start','live','retro'):
            return self.send_error(400)
        s.queue.append(cmd)
        self.send_response(204)
        self.end_headers()


_lock = threading.Lock()
_active = None


def control(handler, data):
    global _active
    with _lock:
        if data.get('action') == 'start':
            source = data.get('sync')
            library = Library(*(str(source.get(k) or '') for k in ('server', 'user', 'token'))) if isinstance(source, dict) else None
            if _active:
                _active.stopped = True
                _active.deadline = 0
            ips = socket.gethostbyname_ex(socket.gethostname())[2]
            ip = next((i for i in ips if any(ipaddress.ip_address(i) in ipaddress.ip_network(net)
                       for net in ('192.168.0.0/16','10.0.0.0/8','172.16.0.0/12'))), None)
            if not ip:
                raise ValueError('No private IPv4 network found.')
            server = ThreadingHTTPServer((ip, 0), Remote)
            server.address = '%s:%s' % server.server_address
            server.code = '%08d' % secrets.randbelow(100000000)
            server.queue = deque(maxlen=8)
            server.id = secrets.token_hex(16)
            server.music = data.get('mode') == 'music'
            server.state = {}
            server.failures = 0
            server.library = library if server.music else None
            server.stopped = False
            server.synced = 0
            server.timeout = .5
            server.deadline = time.monotonic() + 15
            def listen():
                with server:
                    while time.monotonic() < server.deadline:
                        server.handle_request()
            threading.Thread(target=listen, daemon=True).start()
            _active = server
            return dict(url='http://' + server.address, code=server.code, id=server.id)
        s = _active
        if not s or data.get('id') != s.id or time.monotonic() >= s.deadline:
            raise ValueError('Remote expired.')
        if data.get('action') == 'stop':
            s.stopped = True
            s.deadline = 0
            return {}
        if s.music:
            state = data.get('state', {})
            s.state = {key: state.get(key) for key in ('title','artist','progress','volume','playing')}
        now = time.monotonic()
        s.deadline = max(s.deadline, now + 15)
        return dict(cmd=s.queue.popleft() if s.queue else None, syncing=bool(s.synced) and now - s.synced < 60)

"""Local web server: serves the Saga UI and a small token-protected JSON API."""
from __future__ import annotations

import json
import logging
import os
import secrets
import sys
import threading
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Any, Callable

from . import config, tagging, tv_remote
from .paths import VERSION, WEB_DIR

log = logging.getLogger("saga.server")
PREFERRED_PORT = 48765
MAX_BODY = 1_000_000


class ApiError(Exception):
    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.status = status


class Handler(SimpleHTTPRequestHandler):
    token = ""
    allowed_hosts: set[str] = set()
    jobs = None  # JobManager, created lazily so the UI still loads without yt-dlp
    desktop = False
    on_show: Callable[[], None] | None = None  # set by the desktop shell: bring the window to the front

    # ---- plumbing -------------------------------------------------------------------------
    def log_message(self, fmt: str, *args: Any) -> None:  # silence per-request console noise
        log.debug(fmt, *args)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        super().end_headers()

    def _host_ok(self) -> bool:
        return (self.headers.get("Host") or "").lower() in self.allowed_hosts

    def _json(self, payload: Any, status: int = 200) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_json(self) -> dict[str, Any]:
        length = int(self.headers.get("Content-Length") or 0)
        if length < 0:
            raise ApiError("Invalid Content-Length.")
        if length > MAX_BODY:
            raise ApiError("Request too large.", 413)
        if not length:
            return {}
        try:
            data = json.loads(self.rfile.read(length).decode("utf-8"))
        except ValueError as exc:
            raise ApiError("Invalid JSON.") from exc
        if not isinstance(data, dict):
            raise ApiError("Expected a JSON object.")
        return data

    # ---- routing --------------------------------------------------------------------------
    def do_GET(self) -> None:
        if not self._host_ok():
            return self.send_error(403, "Forbidden host")
        path = self.path.split("?", 1)[0]
        if path.startswith("/api/"):
            return self._api("GET", path)
        if path in {"/", "/index.html"}:
            return self._index()
        super().do_GET()

    def do_POST(self) -> None:
        if not self._host_ok():
            return self.send_error(403, "Forbidden host")
        path = self.path.split("?", 1)[0]
        if not path.startswith("/api/"):
            return self.send_error(404)
        self._api("POST", path)

    def _index(self) -> None:
        html = (Path(self.directory) / "index.html").read_text(encoding="utf-8")
        tag = f'<meta name="saga-token" content="{self.token}"><meta name="saga-desktop" content="{int(self.desktop)}">'
        body = html.replace("<head>", "<head>" + tag, 1).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _api(self, method: str, path: str) -> None:
        if not secrets.compare_digest(self.headers.get("X-Saga-Token", ""), self.token):
            return self._json({"error": "Unauthorized."}, 401)
        route: Callable[..., Any] | None = ROUTES.get((method, path))
        if route is None:
            return self._json({"error": "Unknown endpoint."}, 404)
        try:
            body = self._read_json() if method == "POST" else {}
            self._json(route(self, body))
        except ApiError as exc:
            self._json({"error": str(exc)}, exc.status)
        except ValueError as exc:
            self._json({"error": str(exc)}, 400)
        except Exception as exc:  # noqa: BLE001
            log.exception("API failure on %s", path)
            self._json({"error": f"Unexpected error: {exc}"}, 500)

    # ---- endpoints ------------------------------------------------------------------------
    def jobmanager(self):
        cls = type(self)
        if cls.jobs is None:
            from .ytdl import JobManager
            cls.jobs = JobManager()
        return cls.jobs


def _status(h: Handler, _body: dict) -> dict:
    try:
        from . import ytdl
        ytdlp, ffmpeg = ytdl.ytdlp_version(), bool(ytdl.ffmpeg_path())
    except Exception as exc:  # yt-dlp missing: the rest of the app keeps working
        ytdlp, ffmpeg = "", False
        log.warning("downloader unavailable: %s", exc)
    return {"version": VERSION, "ytdlp": ytdlp, "ffmpeg": ffmpeg, "desktop": h.desktop, "config": config.load()}


def _config(_h: Handler, body: dict) -> dict:
    return config.update(body)


def _info(_h: Handler, body: dict) -> dict:
    from . import ytdl
    return ytdl.fetch_info(str(body.get("url", "")))


def _search(_h: Handler, body: dict) -> dict:
    query = str(body.get("query", "")).strip()
    if not query:
        raise ApiError("Enter a title or artist to search.")
    try:
        return {"results": tagging.itunes_search(query)}
    except Exception as exc:  # noqa: BLE001
        raise ApiError("The online catalogue could not be reached.", 502) from exc


def _download(h: Handler, body: dict) -> dict:
    items = body.get("items")
    if not isinstance(items, list) or not items:
        raise ApiError("Select at least one song.")
    manager = h.jobmanager()
    return {"jobs": [manager.submit(item) for item in items[:100] if isinstance(item, dict)]}


def _jobs(h: Handler, _body: dict) -> dict:
    return {"jobs": h.jobmanager().snapshot()}


def _cancel(h: Handler, body: dict) -> dict:
    return {"ok": h.jobmanager().cancel(str(body.get("id", "")))}


def _clear(h: Handler, _body: dict) -> dict:
    h.jobmanager().clear_finished()
    return {"ok": True}


def _update(_h: Handler, _body: dict) -> dict:
    from . import ytdl
    try:
        return {"message": ytdl.update_ytdlp()}
    except Exception as exc:  # noqa: BLE001
        raise ApiError(f"Update failed: {exc}", 502) from exc


def _open_folder(_h: Handler, _body: dict) -> dict:
    folder = Path(config.load()["music_dir"])
    folder.mkdir(parents=True, exist_ok=True)
    if sys.platform == "win32":
        os.startfile(folder)  # noqa: S606 - local folder chosen by the user
    return {"ok": True}


def _show(h: Handler, _body: dict) -> dict:
    """A second launch asks the running instance to show its window instead of starting again."""
    callback = type(h).on_show
    if callback is None:
        return {"ok": False}
    callback()
    return {"ok": True}


ROUTES: dict[tuple[str, str], Callable[..., Any]] = {
    ("GET", "/api/status"): _status,
    ("POST", "/api/tv-remote"): tv_remote.control,
    ("POST", "/api/config"): _config,
    ("POST", "/api/yt/info"): _info,
    ("POST", "/api/meta/search"): _search,
    ("POST", "/api/yt/download"): _download,
    ("GET", "/api/jobs"): _jobs,
    ("POST", "/api/jobs/cancel"): _cancel,
    ("POST", "/api/jobs/clear"): _clear,
    ("POST", "/api/ytdlp/update"): _update,
    ("POST", "/api/system/open-folder"): _open_folder,
    ("POST", "/api/system/show"): _show,
}


class SagaHTTPServer(ThreadingHTTPServer):
    """Exclusive bind: on Windows SO_REUSEADDR would let a second instance share (and shadow) the port."""
    allow_reuse_address = False

    def server_bind(self) -> None:
        import socket
        if hasattr(socket, "SO_EXCLUSIVEADDRUSE"):
            self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        super().server_bind()


def create_server(desktop: bool = False) -> ThreadingHTTPServer:
    """Bind 127.0.0.1 on the preferred port (stable origin keeps localStorage), else any free one."""
    handler = type("SagaHandler", (Handler,), {})
    handler.token = secrets.token_urlsafe(24)
    handler.desktop = desktop
    last_error: Exception | None = None
    for port in [PREFERRED_PORT, *range(PREFERRED_PORT + 1, PREFERRED_PORT + 60), 0]:
        try:
            server = SagaHTTPServer(("127.0.0.1", port), partial(handler, directory=str(WEB_DIR)))
        except OSError as exc:
            last_error = exc
            continue
        actual = server.server_port
        handler.allowed_hosts = {f"127.0.0.1:{actual}", f"localhost:{actual}"}
        server.daemon_threads = True
        server.saga_token = handler.token  # type: ignore[attr-defined]
        server.saga_handler = handler  # type: ignore[attr-defined]
        return server
    raise SystemExit(f"No free local port found: {last_error}")


def serve_in_thread(server: ThreadingHTTPServer) -> threading.Thread:
    thread = threading.Thread(target=server.serve_forever, name="saga-http", daemon=True)
    thread.start()
    return thread

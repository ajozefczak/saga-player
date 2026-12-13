"""Single-instance guard for the desktop app.

A second Saga would bind another port, i.e. another browser origin, and so start with empty
localStorage (themes, journal, settings). Instead it asks the running instance to show itself.
"""
from __future__ import annotations

import json
import logging
import sys
import urllib.request
from pathlib import Path

from .paths import data_dir

log = logging.getLogger("saga.instance")
MUTEX_NAME = "Local\\SagaPlayerSingleInstance"
ERROR_ALREADY_EXISTS = 183


def _info_path() -> Path:
    return data_dir() / "instance.json"


class SingleInstance:
    """Holds a named mutex on Windows; elsewhere every launch counts as the first one."""

    def __init__(self) -> None:
        self._handle = None
        self.first = True
        if sys.platform != "win32":
            return
        try:
            import ctypes
            kernel32 = ctypes.windll.kernel32
            kernel32.CreateMutexW.restype = ctypes.c_void_p
            self._handle = kernel32.CreateMutexW(None, False, MUTEX_NAME)
            self.first = kernel32.GetLastError() != ERROR_ALREADY_EXISTS
        except (OSError, AttributeError) as exc:  # never block startup on the guard itself
            log.warning("single-instance guard unavailable: %s", exc)

    def publish(self, port: int, token: str) -> None:
        """Tell later launches where to find this instance."""
        try:
            _info_path().write_text(json.dumps({"port": port, "token": token}), encoding="utf-8")
        except OSError as exc:
            log.warning("could not write instance file: %s", exc)

    def release(self) -> None:
        try:
            _info_path().unlink(missing_ok=True)
        except OSError:
            pass
        if self._handle:
            import ctypes
            ctypes.windll.kernel32.CloseHandle(ctypes.c_void_p(self._handle))
            self._handle = None


def activate_running() -> bool:
    """Ask the running instance to show its window. True if it answered."""
    try:
        info = json.loads(_info_path().read_text(encoding="utf-8"))
        port, token = int(info["port"]), str(info["token"])
    except (OSError, ValueError, KeyError, TypeError):
        return False
    request = urllib.request.Request(
        f"http://127.0.0.1:{port}/api/system/show", data=b"{}", method="POST",
        headers={"X-Saga-Token": token, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(request, timeout=5) as response:  # noqa: S310 - loopback only
            return bool(json.loads(response.read() or b"{}").get("ok"))
    except (OSError, ValueError) as exc:
        log.info("running instance did not answer: %s", exc)
        return False

"""Locations of bundled resources and per-user data."""
from __future__ import annotations

import os
import sys
from pathlib import Path

APP_NAME = "Saga"
VERSION = "2.3.0"
FROZEN = bool(getattr(sys, "frozen", False))


def resource_dir() -> Path:
    """Root that contains the `web` folder (PyInstaller bundle or source tree)."""
    if FROZEN:
        return Path(getattr(sys, "_MEIPASS", Path(sys.executable).parent))
    return Path(__file__).resolve().parent.parent


def data_dir() -> Path:
    base = os.environ.get("APPDATA") or os.environ.get("XDG_DATA_HOME") or str(Path.home() / ".local" / "share")
    path = Path(base) / APP_NAME
    path.mkdir(parents=True, exist_ok=True)
    return path


WEB_DIR = resource_dir() / "web"

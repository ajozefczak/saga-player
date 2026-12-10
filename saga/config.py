"""Small JSON settings store shared by the server and the desktop shell."""
from __future__ import annotations

import json
import threading
from pathlib import Path
from typing import Any

from .paths import data_dir

DEFAULTS: dict[str, Any] = {
    "music_dir": str(Path.home() / "Music" / "Saga"),
    "audio_format": "mp3",      # mp3 | m4a | opus | flac
    "audio_quality": "320",     # kbps, ignored for flac
    "auto_lookup": True,        # fill metadata from the iTunes catalogue when confident
    "embed_cover": True,
    "window": {"width": 1360, "height": 860},
    "mini": {},                 # {"rect": [l, t, r, b]} in physical pixels once the mini player was placed
}
FORMATS = {"mp3", "m4a", "opus", "flac"}
QUALITIES = {"128", "192", "256", "320"}
EDITABLE = {"music_dir", "audio_format", "audio_quality", "auto_lookup", "embed_cover"}

_lock = threading.Lock()
_path = data_dir() / "config.json"


def load() -> dict[str, Any]:
    with _lock:
        data = dict(DEFAULTS)
        try:
            stored = json.loads(_path.read_text(encoding="utf-8"))
            if isinstance(stored, dict):
                data.update({k: v for k, v in stored.items() if k in DEFAULTS})
        except (OSError, ValueError):
            pass
        return data


def _write(data: dict[str, Any]) -> None:
    tmp = _path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")
    tmp.replace(_path)


def update(changes: dict[str, Any]) -> dict[str, Any]:
    """Validate and persist user-editable settings. Raises ValueError on bad input."""
    clean: dict[str, Any] = {}
    for key, value in changes.items():
        if key not in EDITABLE:
            continue
        if key == "music_dir":
            if not isinstance(value, str) or not value.strip():
                raise ValueError("Choose a library folder.")
            folder = Path(value.strip()).expanduser()
            try:
                folder.mkdir(parents=True, exist_ok=True)
            except OSError as exc:
                raise ValueError(f"Cannot use this folder: {exc.strerror or exc}") from exc
            value = str(folder.resolve())
        elif key == "audio_format" and value not in FORMATS:
            raise ValueError("Unsupported audio format.")
        elif key == "audio_quality" and str(value) not in QUALITIES:
            raise ValueError("Unsupported audio quality.")
        elif key in {"auto_lookup", "embed_cover"}:
            value = bool(value)
        clean[key] = str(value) if key == "audio_quality" else value
    with _lock:
        data = dict(DEFAULTS)
        try:
            data.update(json.loads(_path.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            pass
        data.update(clean)
        _write(data)
    return load()


def _patch(key: str, changes: dict[str, Any]) -> None:
    with _lock:
        data = dict(DEFAULTS)
        try:
            data.update(json.loads(_path.read_text(encoding="utf-8")))
        except (OSError, ValueError):
            pass
        current = data.get(key) if isinstance(data.get(key), dict) else {}
        data[key] = {**current, **changes}
        _write(data)


def _clean_rect(rect: Any) -> list[int] | None:
    try:
        left, top, right, bottom = (int(v) for v in rect)
    except (TypeError, ValueError):
        return None
    return [left, top, right, bottom] if right > left and bottom > top else None


def save_window(width: int | None, height: int | None, rect: Any = None, maximized: bool | None = None) -> None:
    """Remember the main window. Size is skipped while maximized; rect is the restored frame in physical pixels."""
    changes: dict[str, Any] = {}
    if width is not None and height is not None and width >= 640 and height >= 480:
        changes.update(width=int(width), height=int(height))
    if rect is not None and (clean := _clean_rect(rect)):
        changes["rect"] = clean
    if maximized is not None:
        changes["maximized"] = bool(maximized)
    if changes:
        _patch("window", changes)


def save_mini(rect: Any) -> None:
    """Remember where the mini player was left (physical pixels)."""
    if clean := _clean_rect(rect):
        _patch("mini", {"rect": clean})

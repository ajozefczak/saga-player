"""Paint the native Windows 11 title bar and window border in the active Saga theme."""
from __future__ import annotations

import ctypes
import re
import sys

DWMWA_USE_IMMERSIVE_DARK_MODE = 20
DWMWA_BORDER_COLOR = 34
DWMWA_CAPTION_COLOR = 35
DWMWA_TEXT_COLOR = 36
_HEX = re.compile(r"^#?([0-9a-fA-F]{6})$")


def _colorref(value: str) -> int | None:
    match = _HEX.match(value or "")
    if not match:
        return None
    r, g, b = (int(match.group(1)[i:i + 2], 16) for i in (0, 2, 4))
    return (b << 16) | (g << 8) | r  # COLORREF is 0x00BBGGRR


DWMWA_WINDOW_CORNER_PREFERENCE = 33
DWMWCP_ROUND = 2


def round_corners(title: str) -> bool:
    """Ask Windows 11 to round a frameless window (the mini player)."""
    if sys.platform != "win32":
        return False
    try:
        hwnd = ctypes.windll.user32.FindWindowW(None, title)
        if not hwnd:
            return False
        value = ctypes.c_int(DWMWCP_ROUND)
        return ctypes.windll.dwmapi.DwmSetWindowAttribute(
            hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, ctypes.byref(value), ctypes.sizeof(value)) == 0
    except (OSError, AttributeError):
        return False


def apply_theme(title: str, background: str, accent: str, text: str = "#eeeede") -> bool:
    """Best effort: silently does nothing on non-Windows or pre-Windows-11 systems."""
    if sys.platform != "win32":
        return False
    bg, border, fg = _colorref(background), _colorref(accent), _colorref(text)
    if bg is None or border is None or fg is None:
        return False
    try:
        hwnd = ctypes.windll.user32.FindWindowW(None, title)
        if not hwnd:
            return False
        dwm = ctypes.windll.dwmapi.DwmSetWindowAttribute
        one = ctypes.c_int(1)
        dwm(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, ctypes.byref(one), ctypes.sizeof(one))
        for attr, value in ((DWMWA_CAPTION_COLOR, bg), (DWMWA_BORDER_COLOR, border), (DWMWA_TEXT_COLOR, fg)):
            c = ctypes.c_int(value)
            dwm(hwnd, attr, ctypes.byref(c), ctypes.sizeof(c))
        return True
    except (OSError, AttributeError):
        return False

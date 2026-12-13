"""Win32 window positions and monitor work areas for multi-monitor support.

Everything here uses physical pixels from the same Win32 calls, so saved positions and monitor
bounds always agree (pywebview's own move/x/y mix scaled and unscaled units). Non-Windows: no-ops.
"""
from __future__ import annotations

import ctypes
import sys
from ctypes import wintypes

from .screens import Rect

SW_SHOWMAXIMIZED = 3
SWP_NOSIZE, SWP_NOZORDER, SWP_NOACTIVATE = 0x0001, 0x0004, 0x0010


class _RECT(ctypes.Structure):
    _fields_ = [("left", ctypes.c_long), ("top", ctypes.c_long), ("right", ctypes.c_long), ("bottom", ctypes.c_long)]


class _MONITORINFO(ctypes.Structure):
    _fields_ = [("cbSize", wintypes.DWORD), ("rcMonitor", _RECT), ("rcWork", _RECT), ("dwFlags", wintypes.DWORD)]


class _WINDOWPLACEMENT(ctypes.Structure):
    _fields_ = [("length", wintypes.UINT), ("flags", wintypes.UINT), ("showCmd", wintypes.UINT),
                ("ptMinPosition", wintypes.POINT), ("ptMaxPosition", wintypes.POINT), ("rcNormalPosition", _RECT)]


def _rect(r: _RECT) -> Rect:
    return (r.left, r.top, r.right, r.bottom)


def _user32():
    return ctypes.windll.user32 if sys.platform == "win32" else None


def monitors() -> list[tuple[Rect, Rect, bool]]:
    """(monitor bounds, work area, is primary) for every connected screen, primary first."""
    user32 = _user32()
    if not user32:
        return []
    found: list[tuple[Rect, Rect, bool]] = []
    proc_type = ctypes.WINFUNCTYPE(ctypes.c_int, wintypes.HMONITOR, wintypes.HDC, ctypes.POINTER(_RECT), wintypes.LPARAM)

    def collect(handle, _hdc, _rect_ptr, _data):
        info = _MONITORINFO()
        info.cbSize = ctypes.sizeof(_MONITORINFO)
        if user32.GetMonitorInfoW(handle, ctypes.byref(info)):
            found.append((_rect(info.rcMonitor), _rect(info.rcWork), bool(info.dwFlags & 1)))
        return 1

    try:
        user32.EnumDisplayMonitors(None, None, proc_type(collect), 0)
    except OSError:
        return []
    found.sort(key=lambda m: not m[2])
    return found


def work_areas() -> list[Rect]:
    return [work for _bounds, work, _primary in monitors()]


def find(title: str) -> int:
    user32 = _user32()
    if not user32:
        return 0
    try:
        return user32.FindWindowW(None, title) or 0
    except OSError:
        return 0


def placement(title: str) -> tuple[Rect, bool] | None:
    """The window's restored (non-maximized) rectangle in screen pixels, and whether it is maximized."""
    user32, hwnd = _user32(), find(title)
    if not hwnd:
        return None
    wp = _WINDOWPLACEMENT()
    wp.length = ctypes.sizeof(_WINDOWPLACEMENT)
    try:
        if not user32.GetWindowPlacement(hwnd, ctypes.byref(wp)):
            return None
        normal = _rect(wp.rcNormalPosition)
        # rcNormalPosition uses workspace coordinates: shift by the primary taskbar when it sits top/left.
        screens = monitors()
        if screens:
            bounds, work, _ = screens[0]
            dx, dy = work[0] - bounds[0], work[1] - bounds[1]
            normal = (normal[0] + dx, normal[1] + dy, normal[2] + dx, normal[3] + dy)
        return normal, wp.showCmd == SW_SHOWMAXIMIZED or bool(user32.IsZoomed(hwnd))
    except OSError:
        return None


def window_rect(title: str) -> Rect | None:
    user32, hwnd = _user32(), find(title)
    if not hwnd:
        return None
    r = _RECT()
    try:
        return _rect(r) if user32.GetWindowRect(hwnd, ctypes.byref(r)) else None
    except OSError:
        return None


def frame_extra(title: str) -> tuple[int, int]:
    """Width and height the window adds around its client area (0, 0 for a truly frameless window)."""
    user32, hwnd = _user32(), find(title)
    if not hwnd:
        return (0, 0)
    outer, inner = _RECT(), _RECT()
    try:
        if not (user32.GetWindowRect(hwnd, ctypes.byref(outer)) and user32.GetClientRect(hwnd, ctypes.byref(inner))):
            return (0, 0)
    except OSError:
        return (0, 0)
    return (max(0, (outer.right - outer.left) - inner.right), max(0, (outer.bottom - outer.top) - inner.bottom))


def window_scale(title: str) -> float | None:
    """DPI scale of the monitor the window is on (Windows 10 1607+), or None when unknown."""
    user32, hwnd = _user32(), find(title)
    if not hwnd:
        return None
    try:
        dpi = user32.GetDpiForWindow(hwnd)
    except (OSError, AttributeError):
        return None
    return dpi / 96 if dpi else None


def is_maximized(title: str) -> bool:
    user32, hwnd = _user32(), find(title)
    try:
        return bool(hwnd and user32.IsZoomed(hwnd))
    except OSError:
        return False


def is_minimized(title: str) -> bool:
    user32, hwnd = _user32(), find(title)
    try:
        return bool(hwnd and user32.IsIconic(hwnd))
    except OSError:
        return False


def move(title: str, rect: Rect, resize: bool = False) -> bool:
    """Move (and optionally resize) without activating or changing visibility; works on hidden windows."""
    user32, hwnd = _user32(), find(title)
    if not hwnd:
        return False
    flags = SWP_NOZORDER | SWP_NOACTIVATE | (0 if resize else SWP_NOSIZE)
    try:
        return bool(user32.SetWindowPos(hwnd, None, rect[0], rect[1], rect[2] - rect[0], rect[3] - rect[1], flags))
    except OSError:
        return False


def scale_factor() -> float:
    """The factor pywebview multiplies initial x/y by on Windows (primary monitor scaling)."""
    if sys.platform != "win32":
        return 1.0
    try:
        return ctypes.windll.shcore.GetScaleFactorForDevice(0) / 100 or 1.0
    except (OSError, AttributeError):
        return 1.0

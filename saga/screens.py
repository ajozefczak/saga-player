"""Window placement across monitors: keep a saved window reachable when the screen layout changes.

Pure geometry so it can be tested anywhere; ``winpos`` supplies the real monitors on Windows.
A rectangle is ``(left, top, right, bottom)`` in virtual-screen pixels.
"""
from __future__ import annotations

from typing import Iterable, Sequence

Rect = tuple[int, int, int, int]
TITLE_BAR = 32        # height of the strip the user grabs to move a window
MIN_GRAB = 120        # that strip must stay this wide on some screen to count as reachable


def width(r: Rect) -> int:
    return r[2] - r[0]


def height(r: Rect) -> int:
    return r[3] - r[1]


def overlap(a: Rect, b: Rect) -> int:
    """Area shared by two rectangles."""
    w = min(a[2], b[2]) - max(a[0], b[0])
    h = min(a[3], b[3]) - max(a[1], b[1])
    return w * h if w > 0 and h > 0 else 0


def reachable(rect: Rect, areas: Iterable[Rect]) -> bool:
    """True when the window's title bar is on a screen, wide enough to grab and drag."""
    grab = (rect[0], rect[1], rect[2], rect[1] + min(TITLE_BAR, height(rect)))
    need = min(MIN_GRAB, width(rect))
    for area in areas:
        w = min(grab[2], area[2]) - max(grab[0], area[0])
        if w >= need and area[1] <= rect[1] < area[3]:
            return True
    return False


def clamp_into(rect: Rect, area: Rect) -> Rect:
    """Shrink the window to fit the area if needed, then slide it fully inside."""
    w, h = min(width(rect), width(area)), min(height(rect), height(area))
    left = min(max(rect[0], area[0]), area[2] - w)
    top = min(max(rect[1], area[1]), area[3] - h)
    return (left, top, left + w, top + h)


def best_area(rect: Rect, areas: Sequence[Rect]) -> Rect:
    """The screen holding most of the window, or the primary (first) one if it is on none."""
    scored = max(areas, key=lambda a: overlap(rect, a))
    return scored if overlap(rect, scored) else areas[0]


def fit(rect: Rect, areas: Sequence[Rect]) -> Rect:
    """Keep a reachable window where it is; otherwise bring it fully onto the most fitting screen."""
    if not areas or reachable(rect, areas):
        return rect
    return clamp_into(rect, best_area(rect, areas))


def corner(size: tuple[int, int], area: Rect, margin: tuple[int, int] = (24, 24)) -> Rect:
    """Bottom-right placement used for the mini player when it has no saved spot."""
    w, h = min(size[0], width(area)), min(size[1], height(area))
    left = max(area[0], area[2] - w - margin[0])
    top = max(area[1], area[3] - h - margin[1])
    return (left, top, left + w, top + h)


def from_saved(saved: object) -> Rect | None:
    """Read a rectangle stored as [left, top, right, bottom]; None when missing or malformed."""
    if not isinstance(saved, (list, tuple)) or len(saved) != 4:
        return None
    try:
        left, top, right, bottom = (int(v) for v in saved)
    except (TypeError, ValueError):
        return None
    return (left, top, right, bottom) if right > left and bottom > top else None


def same_size(rect: Rect, size: tuple[int, int]) -> Rect:
    """Keep the top-left corner, use another size."""
    return (rect[0], rect[1], rect[0] + size[0], rect[1] + size[1])

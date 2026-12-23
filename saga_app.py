"""Saga desktop application: main window, mini player and system-tray controls around the local server."""
from __future__ import annotations

import json
import logging
import sys
import threading
import time
import webbrowser

from saga import config, instance, runtime, screens, server, winframe, winpos
from saga.paths import WEB_DIR, data_dir

TITLE = "Saga"
MINI_TITLE = "Saga Mini"
MINI_SIZE = (380, 140)  # logical pixels of the client area; mini.html adapts if Windows gives less
MINI_MAX_HEIGHT = 240  # logical pixels; the most fit_mini grows the mini player to
SCREEN_POLL_SECONDS = 2.0
SAVE_DELAY_SECONDS = 1.0
log = logging.getLogger("saga.app")


class Shell:
    """Owns the windows and the tray icon; every UI surface talks to the player through here."""

    def __init__(self) -> None:
        self._main = None
        self._mini = None
        self._tray = None
        self._quitting = False
        self._told_about_tray = False
        self._start_maximized = False
        self._mini_placed = False
        self._save_timers: dict[str, threading.Timer] = {}
        self._screens_seen: tuple = ()
        self.mini_visible = False
        self._mini_height = MINI_SIZE[1]

    # ---- player remote -------------------------------------------------------------------
    def _js(self, code: str):
        try:
            return self._main.evaluate_js(code)
        except Exception as exc:  # window not ready or page reloading
            log.debug("evaluate_js failed: %s", exc)
            return None

    def remote_state(self) -> str:
        return self._js("JSON.stringify(window.sagaRemoteState?sagaRemoteState():null)") or "null"

    def remote(self, command: str, value=None) -> str:
        if command not in {"toggle", "next", "prev", "volume", "seek", "sleep"}:
            return self.remote_state()
        return self._js(f"JSON.stringify(window.sagaRemote?sagaRemote({json.dumps(command)},{json.dumps(value)}):null)") or "null"

    # ---- windows --------------------------------------------------------------------------
    def show_main(self) -> None:
        if self._mini:
            self.remember_mini()
            self.mini_visible = False
            self._mini.hide()
        self.keep_on_screen(TITLE)
        self._main.show()
        if sys.platform != "win32" or winpos.is_minimized(TITLE):
            self._main.restore()  # un-minimize, but leave a maximized window maximized

    def show_mini(self) -> None:
        self._place_mini()
        self.mini_visible = True
        self._mini.show()
        self._main.hide()
        self._mini_placed = True
        self.keep_on_screen(MINI_TITLE)
        winframe.round_corners(MINI_TITLE)
        threading.Thread(target=self._wake_mini, name="saga-wake-mini", daemon=True).start()
        self._notify_tray_once()

    def _place_mini(self) -> None:
        """Saved spot if it is still on a screen, otherwise the bottom-right corner of the primary screen.

        The size is set every time: pywebview sizes a window before it drops the frame, so the mini
        player could come up shorter than MINI_SIZE and cut off its controls. Keeping the window's own
        (possibly short) size, as 2.2-2.4 did, also saved that short size for the next start.
        """
        areas = winpos.work_areas()
        if not areas:
            try:  # non-Windows fallback through pywebview
                import webview
                screen = webview.screens[0]
                self._mini.resize(*MINI_SIZE)
                self._mini.move(screen.x + screen.width - MINI_SIZE[0] - 24, screen.y + screen.height - MINI_SIZE[1] - 72)
            except Exception:
                pass
            return
        size = mini_window_size(winpos.window_scale(MINI_TITLE) or winpos.scale_factor(), winpos.frame_extra(MINI_TITLE), self._mini_height)
        saved = screens.from_saved(config.load()["mini"].get("rect"))
        target = screens.fit(screens.same_size(saved, size), areas) if saved else screens.corner(size, areas[0], (24, 24))
        winpos.move(MINI_TITLE, target, resize=True)

    def fit_mini(self, height) -> None:
        try:
            wanted = int(height)
        except (TypeError, ValueError):
            return
        wanted = max(MINI_SIZE[1], min(MINI_MAX_HEIGHT, wanted))
        if wanted <= self._mini_height:
            return
        log.info("mini player content needs %s px, growing from %s", wanted, self._mini_height)
        self._mini_height = wanted
        rect = winpos.window_rect(MINI_TITLE)
        if not rect:
            try:
                self._mini.resize(MINI_SIZE[0], wanted)
            except Exception:  # noqa: BLE001
                pass
            return
        size = mini_window_size(winpos.window_scale(MINI_TITLE) or winpos.scale_factor(), winpos.frame_extra(MINI_TITLE), wanted)
        target = (rect[0], rect[3] - size[1], rect[0] + size[0], rect[3])  # grow upwards: it usually sits in the bottom corner
        areas = winpos.work_areas()
        winpos.move(MINI_TITLE, screens.clamp_into(target, screens.best_area(target, areas)) if areas else target, resize=True)

    def keep_on_screen(self, title: str) -> None:
        """Bring a window back onto a connected screen when its title bar cannot be reached."""
        areas = winpos.work_areas()
        rect = winpos.window_rect(title)
        if not areas or not rect or (title == TITLE and winpos.is_maximized(title)):
            return  # Windows itself moves maximized windows off a disconnected monitor
        target = screens.fit(rect, areas)
        if target != rect:
            log.info("moving %s from %s to %s (screen layout changed)", title, rect, target)
            winpos.move(title, target, resize=screens.width(target) != screens.width(rect)
                        or screens.height(target) != screens.height(rect))

    def watch_screens(self) -> None:
        """Poll the monitor layout; when a screen is added or removed, rescue stranded windows."""
        self._screens_seen = tuple(winpos.work_areas())
        while not self._quitting:
            time.sleep(SCREEN_POLL_SECONDS)
            layout = tuple(winpos.work_areas())
            if layout and layout != self._screens_seen:
                log.info("screen layout changed: %s", layout)
                self._screens_seen = layout
                for title in (TITLE, MINI_TITLE):
                    self.keep_on_screen(title)

    # ---- remembering positions ------------------------------------------------------------
    def remember_main(self) -> None:
        placed = winpos.placement(TITLE)
        maximized = placed[1] if placed else None
        try:
            width, height = (None, None) if maximized else (self._main.width, self._main.height)
        except Exception:
            width = height = None
        config.save_window(width, height, rect=placed[0] if placed else None, maximized=maximized)

    def remember_mini(self) -> None:
        if self._mini_placed and (rect := winpos.window_rect(MINI_TITLE)):
            config.save_mini(rect)

    def _save_soon(self, name: str, action) -> None:
        """Debounce move/resize events so a drag writes the settings file once."""
        old = self._save_timers.get(name)
        if old:
            old.cancel()
        timer = threading.Timer(SAVE_DELAY_SECONDS, action)
        timer.daemon = True
        self._save_timers[name] = timer
        timer.start()

    def on_main_shown(self) -> None:
        if self._start_maximized:
            self._main.maximize()
        self.keep_on_screen(TITLE)

    def on_main_moved(self, *_args) -> None:
        self._save_soon("main", self.remember_main)

    def on_mini_moved(self, *_args) -> None:
        if self._mini_placed:
            self._save_soon("mini", self.remember_mini)

    def _wake_mini(self) -> None:
        try:  # evaluate_js waits for the page; keep that off the caller's thread
            self._mini.evaluate_js("window.sagaMiniWake&&sagaMiniWake()")
        except Exception:  # noqa: BLE001
            pass

    def hide_all(self) -> None:
        if not self._tray:  # without a tray icon a hidden Saga could never be reached again
            self.show_main()
            return
        self.remember_mini()
        self.mini_visible = False
        self._mini.hide()
        self._main.hide()
        self._notify_tray_once()

    def quit(self) -> None:
        self.remember_mini()
        self._quitting = True
        if self._tray:
            self._tray.stop()
        for window in (self._mini, self._main):
            try:
                window.destroy()
            except Exception:
                pass

    def on_main_closing(self):
        try:
            self.remember_main()
        except Exception as exc:  # noqa: BLE001 - never block closing on a settings write
            log.warning("could not save window position: %s", exc)
        if self._quitting or not self._tray:
            self.remember_mini()
            # pywebview only exits once every window is gone: take the hidden mini player down too,
            # otherwise an invisible Saga keeps running.
            self._quitting = True
            if self._tray:
                self._tray.stop()
            threading.Thread(target=self._destroy_mini, name="saga-close-mini", daemon=True).start()
            return True
        self.hide_all()
        return False  # keep playing in the tray

    def _destroy_mini(self) -> None:
        try:
            self._mini.destroy()
        except Exception:  # noqa: BLE001 - already gone
            pass

    def _notify_tray_once(self) -> None:
        if self._tray and not self._told_about_tray:
            self._told_about_tray = True
            try:
                self._tray.notify("Saga keeps playing here. Click the tray icon to open it again.", "Saga")
            except Exception:
                pass

    # ---- tray -----------------------------------------------------------------------------
    def start_tray(self) -> None:
        try:
            import pystray
            from PIL import Image
        except ImportError:
            log.warning("pystray not available: no tray icon")
            return
        try:
            self._build_tray(pystray, Image)
        except Exception:  # a broken tray must never take the player down
            log.exception("tray icon failed")
            self._tray = None

    def _build_tray(self, pystray, Image) -> None:
        item, menu = pystray.MenuItem, pystray.Menu

        def sleep_after(minutes: int):
            return lambda: self.remote("sleep", minutes)  # pystray wants 0-2 positional parameters

        sleep = menu(*(item(f"{m} minutes", sleep_after(m)) for m in (15, 30, 45, 60, 90)),
                     menu.SEPARATOR, item("Off", sleep_after(0)))
        self._tray = pystray.Icon("Saga", Image.open(WEB_DIR / "assets" / "saga-logo.png"), "Saga", menu(
            item("Open Saga", lambda: self.show_main(), default=True),
            item("Mini player", lambda: self.show_mini()),
            menu.SEPARATOR,
            item("Play / Pause", lambda: self.remote("toggle")),
            item("Next track", lambda: self.remote("next")),
            item("Previous track", lambda: self.remote("prev")),
            item("Sleep timer", sleep),
            menu.SEPARATOR,
            item("Quit Saga", lambda: self.quit()),
        ))
        threading.Thread(target=self._tray.run, name="saga-tray", daemon=True).start()


class MainBridge:
    """window.pywebview.api in the main window."""

    def __init__(self, shell: Shell) -> None:
        self._shell = shell

    def saga_update(self, expected=None) -> dict:
        from saga import updates
        result = updates.request(expected)
        if result.get("restart"):
            threading.Timer(0.5, self._shell.quit).start()
        return result

    def pick_folder(self) -> str | None:
        import webview
        result = self._shell._main.create_file_dialog(webview.FOLDER_DIALOG, directory=config.load()["music_dir"])
        return result[0] if result else None

    def set_frame_theme(self, background: str, border: str, text: str) -> bool:
        applied = winframe.apply_theme(TITLE, background, border, text)
        winframe.apply_theme(MINI_TITLE, background, border, text)
        log.info("frame theme %s/%s applied=%s", background, border, applied)
        return applied

    def show_mini(self) -> None:
        self._shell.show_mini()


class MiniBridge:
    """window.pywebview.api in the mini player."""

    def __init__(self, shell: Shell) -> None:
        self._shell = shell

    def state(self) -> str:
        if not self._shell.mini_visible:  # hidden: don't wake the main window's page every poll
            return '{"hidden":true}'
        return self._shell.remote_state()

    def command(self, name: str, value=None) -> str:
        return self._shell.remote(name, value)

    def expand(self) -> None:
        self._shell.show_main()

    def hide(self) -> None:
        self._shell.hide_all()

    def fit(self, height) -> None:
        """mini.html asks for a taller window when its controls would be cut off."""
        self._shell.fit_mini(height)


def mini_window_size(scale: float, frame: tuple[int, int] = (0, 0), height: int | None = None) -> tuple[int, int]:
    """Physical outer size that gives the mini player a MINI_SIZE client area (or a taller one) at this DPI scale."""
    return (round(MINI_SIZE[0] * scale) + frame[0], round((height or MINI_SIZE[1]) * scale) + frame[1])


def initial_positions(settings: dict) -> dict[str, tuple[int | None, int | None]]:
    """Where to create the windows: saved spots that are still on a connected screen, in pywebview units.

    pywebview multiplies the initial x/y by the primary scale factor, so physical pixels are divided by it.
    Returns (None, None) to let pywebview centre the window when nothing usable is saved.
    """
    result: dict[str, tuple[int | None, int | None]] = {"main": (None, None), "mini": (None, None)}
    areas = winpos.work_areas()
    if not areas:
        return result
    scale = winpos.scale_factor()
    main = screens.from_saved(settings["window"].get("rect"))
    if main:
        rect = screens.fit(main, areas)
        result["main"] = (round(rect[0] / scale), round(rect[1] / scale))
    mini_size = (round(MINI_SIZE[0] * scale), round(MINI_SIZE[1] * scale))
    saved_mini = screens.from_saved(settings["mini"].get("rect"))
    mini = screens.fit(screens.same_size(saved_mini, mini_size), areas) if saved_mini else screens.corner(mini_size, areas[0])
    result["mini"] = (round(mini[0] / scale), round(mini[1] / scale))
    return result


def main() -> int:
    runtime.prepare()
    guard = instance.SingleInstance()
    if not guard.first:
        if instance.activate_running():
            log.info("Saga is already running: showed the existing window")
            return 0
        log.warning("another Saga holds the instance lock but did not answer; starting anyway")
    try:
        return _run(guard)
    finally:
        guard.release()


def _run(guard: instance.SingleInstance) -> int:
    httpd = server.create_server(desktop=True)
    server.serve_in_thread(httpd)
    url = f"http://127.0.0.1:{httpd.server_port}/"
    try:
        import webview
    except ImportError:  # keep browser fallback only when running from source
        if getattr(sys, "frozen", False):
            raise RuntimeError("The bundled WebView component could not load. See startup.log for the original error.")
        webbrowser.open(url)
        print(f"Saga is running at {url} (close this window to quit)")
        try:
            input()
        except (EOFError, KeyboardInterrupt):
            pass
        return 0

    settings = config.load()
    size, start = settings["window"], initial_positions(settings)
    shell = Shell()
    shell._start_maximized = bool(size.get("maximized"))
    shell._main = webview.create_window(TITLE, url, width=size["width"], height=size["height"], min_size=(900, 600),
                                        x=start["main"][0], y=start["main"][1],
                                        background_color="#111513", js_api=MainBridge(shell), text_select=True)
    shell._mini = webview.create_window(MINI_TITLE, url + "mini.html", width=MINI_SIZE[0], height=MINI_SIZE[1],
                                        x=start["mini"][0], y=start["mini"][1],
                                        frameless=True, easy_drag=False, on_top=True, resizable=False, hidden=True,
                                        background_color="#111513", js_api=MiniBridge(shell))
    shell._main.events.closing += shell.on_main_closing
    shell._main.events.shown += shell.on_main_shown
    shell._main.events.moved += shell.on_main_moved
    shell._main.events.resized += shell.on_main_moved
    shell._main.events.maximized += shell.on_main_moved
    shell._main.events.restored += shell.on_main_moved
    shell._mini.events.moved += shell.on_mini_moved
    shell._mini.events.closing += lambda: shell._quitting  # the mini player only hides
    threading.Thread(target=shell.watch_screens, name="saga-screens", daemon=True).start()
    httpd.saga_handler.on_show = shell.show_main
    guard.publish(httpd.server_port, httpd.saga_token)
    shell.start_tray()
    webview.start(private_mode=False, storage_path=str(data_dir() / "webview"))
    shell.quit()
    httpd.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())

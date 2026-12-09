"""Saga desktop application: main window, mini player and system-tray controls around the local server."""
from __future__ import annotations

import json
import logging
import sys
import threading
import webbrowser

from saga import config, instance, runtime, server, winframe
from saga.paths import WEB_DIR, data_dir

TITLE = "Saga"
MINI_TITLE = "Saga Mini"
MINI_SIZE = (380, 140)  # logical pixels of the client area; mini.html adapts if Windows gives less
log = logging.getLogger("saga.app")


class Shell:
    """Owns the windows and the tray icon; every UI surface talks to the player through here."""

    def __init__(self) -> None:
        self._main = None
        self._mini = None
        self._tray = None
        self._quitting = False
        self._told_about_tray = False
        self.mini_visible = False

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
            self.mini_visible = False
            self._mini.hide()
        self._main.show()
        self._main.restore()

    def show_mini(self) -> None:
        # pywebview sizes a window before it drops the frame, so a frameless window can lose the
        # height of the old title bar and come up cut off at the bottom: set the size again here.
        try:
            self._mini.resize(*MINI_SIZE)
        except Exception as exc:  # noqa: BLE001
            log.debug("mini resize failed: %s", exc)
        try:
            import webview
            screen = webview.screens[0]
            self._mini.move(screen.x + screen.width - MINI_SIZE[0] - 24, screen.y + screen.height - MINI_SIZE[1] - 72)
        except Exception:
            pass
        self.mini_visible = True
        self._mini.show()
        self._main.hide()
        winframe.round_corners(MINI_TITLE)
        threading.Thread(target=self._wake_mini, name="saga-wake-mini", daemon=True).start()
        self._notify_tray_once()

    def _wake_mini(self) -> None:
        try:  # evaluate_js waits for the page; keep that off the caller's thread
            self._mini.evaluate_js("window.sagaMiniWake&&sagaMiniWake()")
        except Exception:  # noqa: BLE001
            pass

    def hide_all(self) -> None:
        if not self._tray:  # without a tray icon a hidden Saga could never be reached again
            self.show_main()
            return
        self.mini_visible = False
        self._mini.hide()
        self._main.hide()
        self._notify_tray_once()

    def quit(self) -> None:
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
            config.save_window(self._main.width, self._main.height)
        except Exception as exc:  # noqa: BLE001 - never block closing on a settings write
            log.warning("could not save window size: %s", exc)
        if self._quitting or not self._tray:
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

    size = config.load()["window"]
    shell = Shell()
    shell._main = webview.create_window(TITLE, url, width=size["width"], height=size["height"], min_size=(900, 600),
                                        background_color="#111513", js_api=MainBridge(shell), text_select=True)
    shell._mini = webview.create_window(MINI_TITLE, url + "mini.html", width=MINI_SIZE[0], height=MINI_SIZE[1],
                                        frameless=True, easy_drag=False, on_top=True, resizable=False, hidden=True,
                                        background_color="#111513", js_api=MiniBridge(shell))
    shell._main.events.closing += shell.on_main_closing
    shell._mini.events.closing += lambda: shell._quitting  # the mini player only hides
    httpd.saga_handler.on_show = shell.show_main
    guard.publish(httpd.server_port, httpd.saga_token)
    shell.start_tray()
    webview.start(private_mode=False, storage_path=str(data_dir() / "webview"))
    shell.quit()
    httpd.shutdown()
    return 0


if __name__ == "__main__":
    sys.exit(main())

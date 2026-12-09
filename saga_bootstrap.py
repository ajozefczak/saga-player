"""Minimal entry point: capture failures before importing any Saga or GUI modules."""
from __future__ import annotations

import os
from pathlib import Path
import sys
import tempfile
import threading
import traceback


def open_startup_log():
    candidates = [Path(os.environ.get('APPDATA') or os.environ.get('XDG_DATA_HOME') or Path.home() / '.local' / 'share') / 'Saga',
                  Path(tempfile.gettempdir()) / 'Saga']
    for folder in candidates:
        try:
            folder.mkdir(parents=True, exist_ok=True)
            path = folder / 'startup.log'
            return path, path.open('a', encoding='utf-8', buffering=1)
        except OSError:
            continue
    return None, None


def report_failure(exc_type, exc, tb, path, handle):
    detail = ''.join(traceback.format_exception(exc_type, exc, tb))
    if handle:
        handle.write(detail + '\n')
        handle.flush()
    message = ('Saga could not continue.\n\n' + str(exc)[:1000] + '\n\n' +
               (f'Details saved to:\n{path}' if path else 'Could not write a log file.\n' + detail[-2500:]))
    if sys.platform == 'win32':
        try:
            import ctypes
            ctypes.windll.user32.MessageBoxW(None, message, 'Saga - startup error', 0x10)
        except Exception:
            pass
    if sys.stderr:
        try:
            sys.stderr.write(message + '\n')
            sys.stderr.flush()
        except Exception:
            pass


def run(loader=None):
    path, handle = open_startup_log()
    if handle:
        from datetime import datetime
        handle.write(f'\n--- Saga startup {datetime.now().isoformat()} | Python {sys.version} | frozen={bool(getattr(sys, "frozen", False))} ---\n')
        try:
            import faulthandler
            faulthandler.enable(file=handle, all_threads=True)
        except (OSError, RuntimeError, ValueError):
            pass
        if sys.stderr is None:
            sys.stderr = handle
        if sys.stdout is None:
            sys.stdout = handle
    def fail(kind, error, tb):
        report_failure(kind, error, tb, path, handle)
    sys.excepthook = fail
    threading.excepthook = lambda args: fail(args.exc_type, args.exc_value, args.exc_traceback)
    try:
        if loader is None:
            from saga_app import main
            loader = main
        result = loader()
        if handle:
            handle.write(f'Saga exited normally: {result or 0}\n')
        return result or 0
    except Exception:
        fail(*sys.exc_info())
        return 1
    except SystemExit as exc:
        if exc.code not in (0, None):
            fail(*sys.exc_info())
        return exc.code if isinstance(exc.code, int) else (1 if exc.code else 0)


if __name__ == '__main__':
    sys.exit(run())

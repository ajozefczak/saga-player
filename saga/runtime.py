"""Process-wide setup shared by the desktop app and the browser launcher."""
from __future__ import annotations

import logging
import os
import subprocess
import sys

from .paths import data_dir


def prepare() -> None:
    """Make a windowed (no console) build behave: working stdio, log file, hidden child consoles."""
    log_file = data_dir() / "saga.log"
    if sys.stdout is None:
        sys.stdout = open(os.devnull, "w", encoding="utf-8")  # noqa: SIM115
    if sys.stderr is None:
        sys.stderr = open(log_file, "a", encoding="utf-8")  # noqa: SIM115
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s",
                        handlers=[logging.FileHandler(log_file, encoding="utf-8")])
    if sys.platform == "win32":
        original = subprocess.Popen.__init__

        def quiet_init(self, *args, **kwargs):  # never flash a console window for ffmpeg & co.
            kwargs["creationflags"] = kwargs.get("creationflags", 0) | subprocess.CREATE_NO_WINDOW
            original(self, *args, **kwargs)

        subprocess.Popen.__init__ = quiet_init  # type: ignore[method-assign]

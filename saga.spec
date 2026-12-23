# PyInstaller recipe for the Saga desktop app: pyinstaller saga.spec --noconfirm
import os
from PyInstaller.utils.hooks import collect_all, collect_submodules

datas = [("web", "web"), ("assets", "assets"), ("update.ps1", ".")]
binaries = []
hiddenimports = collect_submodules("yt_dlp") + collect_submodules("mutagen") + ["webview.platforms.edgechromium"]

for package in ("imageio_ffmpeg", "webview", "clr_loader", "pythonnet", "pystray"):
    d, b, h = collect_all(package)
    datas += d
    binaries += b
    hiddenimports += h

a = Analysis(
    ["saga_bootstrap.py"],
    pathex=["."],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    excludes=["tkinter", "test", "unittest", "pydoc_data"],
)
pyz = PYZ(a.pure)
exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="Saga",
    console=os.environ.get("SAGA_DIAGNOSTIC_BUILD") == "1",
    icon="assets/saga.ico",
    upx=False,
)
coll = COLLECT(exe, a.binaries, a.datas, name="Saga", upx=False)

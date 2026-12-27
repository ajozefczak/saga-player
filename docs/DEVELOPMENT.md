# Development

## Run from source

Python 3.11 or newer.

```bash
pip install -r requirements.txt
```

```bash
python saga_app.py
```

This opens the native window. `python start.py` serves the same interface in your browser.

## Test

```bash
python -m unittest discover -s tests
```

```bash
node --test tests/*.cjs
```

## Build

```powershell
powershell -ExecutionPolicy Bypass -File build.ps1
```

The result is `release\Saga\Saga.exe` and a ZIP. Build from a short path such as `C:\saga`: very long folder names break PyInstaller on Windows.

`Build-Saga.cmd` keeps the console open, writes `build.log` beside the sources and stops if a dependency fails to install. `Build-Saga.cmd -Diagnostic` makes a console build.

## Project layout

| Path | Contents |
|---|---|
| `saga_app.py` | Desktop entry point: pywebview window and local server |
| `start.py` | The same server, opened in your browser |
| `saga/` | Server, phone pairing and sync, yt-dlp pipeline, tagging, updates, window theming |
| `web/` | The interface in plain HTML, CSS and JavaScript; `pages.css` is the shared page style |
| `tests/` | Python and Node regression tests |
| `saga.spec`, `build.ps1`, `requirements*.txt` | Packaging with pinned versions |

## Releases

GitHub Actions tests and packages every push to `main` and publishes it as `main-<commit>`. The in-app updater looks for exactly that tag, so do not rename or delete the release of the current commit.

## Security model

- The local server listens on 127.0.0.1 only. API calls need a per-launch token embedded in the page, and other `Host` headers are rejected.
- The importer accepts only YouTube links. yt-dlp updates are checked against their published SHA-256 checksum.
- The Jellyfin password is never stored. The session token stays in the window's session storage.
- Phone pairing is off until you enable it. It opens a separate listener on a private IPv4 address, needs an 8-digit code and locks after ten wrong attempts. Traffic to the phone, including the code, is unencrypted local HTTP, so use trusted Wi-Fi only. The Jellyfin address and token stay on the computer.
- Only one Saga runs at a time. A second launch brings the running window to the front.

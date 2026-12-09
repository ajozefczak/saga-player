# Saga 2.1

A Norse-inspired music front end for Jellyfin, now a standalone Windows app with a YouTube importer.

**Status: experimental.** A Windows startup crash has been reported and is still under investigation. Startup diagnostics and persistent launchers are included; this source snapshot is not a verified stable Windows release.
Feature documentation for the player itself (queue, lyrics, equalizer, Listening Room, library care…) is in [docs/FEATURES.md](docs/FEATURES.md).

## Startup diagnostics

Build with `Build-Saga.cmd` (or `Build-Saga.cmd -Diagnostic` for a console build). It keeps the console open and writes `build.log` beside the sources. The build stops if dependency installation fails.

After building, use `release\Saga\Run-Saga.cmd`. Keep the entire `Saga` folder, including `_internal`, together. The launcher waits for the application, displays its exit code and stays open. Logs are in `%APPDATA%\Saga`: `startup.log`, `launcher-error.log`, `launcher-out.log` and the existing `saga.log`. Startup logging begins before importing the application; Python failures display a persistent error dialog on Windows. Failures before Python starts may only appear in the launcher output or the diagnostic build console. If the normal log directory is unwritable, startup logging falls back to `%TEMP%\Saga`.

The interactive vinyl update is included. This package adds diagnostics; the reported Windows crash has not yet been reproduced or its root cause established.

## Szybki start / Quick start

| Goal | How |
|---|---|
| Use the app | Unzip `Saga-2.1.0-windows.zip` and run `Saga\Saga.exe`. No Python needed. |
| Run from source | Python 3.11+ (pythonnet needs it). `pip install -r requirements.txt`, then `python saga_app.py` (native window) or `python start.py` (browser). |
| Build the exe | `powershell -ExecutionPolicy Bypass -File build.ps1` → `release\Saga\Saga.exe` and a zip. Build from a short path (e.g. `C:\saga`); very long folder names break PyInstaller on Windows. |
| Run the tests | `python -m unittest discover -s tests` |

Requires Windows 10/11 with the Microsoft Edge WebView2 runtime (preinstalled on Windows 11). The title bar and window border follow the active Saga theme on Windows 11.

## Interactive vinyl update

In the Listening Room, grab the exposed vinyl edge and drag the record out of its sleeve onto the turntable. The turntable highlights a valid drop. Releasing elsewhere, pressing Escape or losing window focus returns the record without changing playback. Mouse, touch and pen use the same gesture. **Pull out record** and **Place on turntable** remain keyboard-accessible alternatives. Reduced-motion preferences skip the landing animation.

Gesture regression checks: `node --test tests/test_room_gesture.cjs`.

## New in 2.1

- **Mini player and tray.** The header button (desktop app) shrinks Saga into a small always-on-top player at the bottom right: cover, title, seek bar, previous / play / next and volume. Closing the main window keeps music playing in the system tray. The tray icon menu has Open Saga, Mini player, Play/Pause, Next, Previous, Sleep timer and Quit; left-click opens Saga.
- **Sleep timer.** Moon button in the playback bar, in expanded Now Playing, in the Listening Room and in the tray menu: 15–90 minutes, a custom time, or the end of the current track. The last 20 seconds fade out, then playback pauses and the volume is restored.
- **Playlist suggestions.** Under every playlist, *Suggested for this playlist* ranks songs from your library by the artists, albums, genres and era already on the playlist, boosted by Jellyfin's Instant Mix when available. Each row has **＋ Add**, a play button and × to hide it; *More ideas* rotates through further candidates.
- **The Listening Room, second pressing.** Ambient light taken from the current record, a large hi-fi deck with spinning vinyl and a moving tonearm, a sleeve that slides its record out, one scrolling shelf (mouse wheel and arrow keys work) and a crate panel for what plays next. Drag and drop still works and every action has a button.
- Your Sagas and Listening journal now use the same plain page heading as the rest of the app.

## Import from YouTube

Sidebar → Tools → **Import from YouTube**.

1. Open *Download settings* once and choose the folder that your Jellyfin music library scans (format MP3/M4A/Opus/FLAC and quality are there too).
2. Paste a video or playlist link and press **Analyze**.
3. Tags are guessed from the video (artist, title, year; "Artist - Title" and YouTube Music "Topic" channels are understood). Edit any field by hand, or press **Find online…** to pick the right release from the iTunes catalogue (fills album, year, genre, track and a proper cover). With *Fill missing album, year and genre* enabled, confident matches are applied automatically at download time. Your own values are never overwritten.
4. Press **Download**. Files are converted, tagged (ID3 / MP4 / Vorbis, with cover) and saved as `Artist/Album/NN - Title.ext`.
5. When the queue finishes Saga asks Jellyfin to rescan (`/Library/Refresh`) and reloads your library. This needs a Jellyfin administrator account; otherwise Jellyfin finds the files on its next scheduled scan. If Jellyfin runs on another computer, pick a shared/mapped folder it can read.

If YouTube changes and downloads start failing, use **Update yt-dlp** in the same panel and restart Saga. The update is checked against yt-dlp's published SHA-256 checksum before it is kept; if an updated copy ever fails to load, Saga sets it aside as `yt-dlp.broken` and falls back to the bundled version.
Only download content you have the right to download.

## Layout

```
saga_app.py     desktop entry point (pywebview window + local server)
start.py        same server, opened in your browser
saga/           server, yt-dlp pipeline, tagging, config, Windows frame theming
web/            the Saga interface (HTML/CSS/JS); pages.css is the shared page style
tests/          backend regression tests
saga.spec, build.ps1, requirements*.txt   packaging (versions are pinned; pyinstaller is in requirements-dev.txt)
```

User data lives in `%APPDATA%\Saga` (settings, log `saga.log`, browser profile, optional updated yt-dlp).

## Security notes

Only one Saga runs at a time: launching it again brings the running window to the front, so settings stored in the page are never split across two origins.

The local server listens on 127.0.0.1 only. API calls need a per-launch token embedded in the page, other `Host` headers are rejected, and only YouTube links are accepted. Your Jellyfin password is never stored; the session token stays in the window's session storage.

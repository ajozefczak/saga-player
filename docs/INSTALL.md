# Install, update and troubleshoot

## Install

1. Download **Saga-Windows.zip** from the [latest release](https://github.com/ajozefczak/saga-player/releases/latest).
2. Extract the whole archive into a folder you can write to. Keep the `Saga` folder together, including `_internal`.
3. Run `Saga\Saga.exe`.

Saga needs Windows 10 or 11 with the Microsoft Edge WebView2 runtime, which is preinstalled on Windows 11, and a Jellyfin server.

## Update

Open **Settings → Updates**, check the revision and size, finish active imports, then choose **Install & restart**. No GitHub login is required. Builds before 2.7 may still ask for GitHub CLI; install the public ZIP instead.

The updater checks the workflow result for the current `main`, the size and SHA-256 digest of the package and its bundled revision. It stages files beside the application and replaces `Saga.exe`, `Run-Saga.cmd`, `revision.txt` and `_internal` after exit, so keep custom files outside `_internal`. If replacement fails or the new version exits at once with an error, it attempts a rollback. Recovery information is in `%APPDATA%\Saga\update.log`. If needed, extract a fresh release ZIP: settings and WebView data stay in your user profile.

## Saga does not start

A startup crash on Windows has been reported. It has not been reproduced yet and its cause is unknown, so logs help a lot.

1. Start `Saga\Run-Saga.cmd` instead of `Saga.exe`. The launcher waits for the application, shows its exit code and stays open.
2. Collect the logs from `%APPDATA%\Saga`: `startup.log`, `launcher-error.log`, `launcher-out.log` and `saga.log`. If that folder is not writable, startup logging uses `%TEMP%\Saga`.
3. Remove anything private and attach them to a [bug report](https://github.com/ajozefczak/saga-player/issues/new/choose).

Startup logging begins before the application is imported, and Python failures show an error dialog. Failures before Python starts may appear only in the launcher output or in a [diagnostic build](DEVELOPMENT.md#build).

## Where Saga keeps its data

`%APPDATA%\Saga` holds settings, logs, the browser profile and an optional updated yt-dlp.

<div align="center">

# Saga

**A Norse-inspired Jellyfin music player for Windows.**<br>
Your own collection, with a Listening Room, concerts, lyrics and a phone remote.

[![Build](https://github.com/ajozefczak/saga-player/actions/workflows/saga-windows.yml/badge.svg?branch=main)](https://github.com/ajozefczak/saga-player/actions/workflows/saga-windows.yml)
![Windows 10 and 11](https://img.shields.io/badge/Windows-10%20%7C%2011-c3dca0?labelColor=17211b)
![Jellyfin](https://img.shields.io/badge/server-Jellyfin-c3dca0?labelColor=17211b)

[**Download**](https://github.com/ajozefczak/saga-player/releases/latest) · [Features](docs/FEATURES.md) · [Changelog](CHANGELOG.md) · [Android app](https://github.com/ajozefczak/SAGA-Mobile) · [Polski](README.pl.md)

<img src="docs/images/hero.webp" alt="Saga on Windows with SAGA Mobile as its remote" width="100%">

</div>

> [!NOTE]
> Saga is experimental. A startup crash on some Windows computers is still being investigated. If it happens to you, [these steps](docs/INSTALL.md#saga-does-not-start) collect the logs that help find it.

## Highlights

- **Listening Room.** Pull a record out of its sleeve, put it on the turntable and let the room take its light from the cover.
- **Your whole library.** Albums, artists, genres, favorites, credits, playlists with suggestions, and a journal of what you play.
- **Now Playing.** Lyrics, equalizer, music videos, looping Canvas visuals, sleep timer and smooth pause.
- **Saga Live and Saga TV.** Split concert recordings into playable setlists, and turn your music videos into channels.
- **At home on the desktop.** Themes, mini player, tray controls and support for several monitors.
- **Import from YouTube.** Download, tag and file music into the folder Jellyfin scans. [Guide](docs/YOUTUBE-IMPORT.md)
- **Pairs with your phone.** Control playback and copy music to [SAGA Mobile](https://github.com/ajozefczak/SAGA-Mobile) over your own Wi-Fi.

<table>
<tr>
<td width="50%"><img src="docs/images/listening-room.webp" alt="Listening Room with a turntable"><br><sub>Listening Room</sub></td>
<td width="50%"><img src="docs/images/player.webp" alt="Expanded Now Playing view"><br><sub>Now Playing</sub></td>
</tr>
<tr>
<td><img src="docs/images/albums.webp" alt="Albums page"><br><sub>Albums</sub></td>
<td><img src="docs/images/album.webp" alt="Album page with its track list"><br><sub>Album page</sub></td>
</tr>
</table>

<sub>Screenshots show the real interface with an invented sample library.</sub>

## Get started

You need Windows 10 or 11 and a [Jellyfin](https://jellyfin.org) server with a music library.

1. Download **Saga-Windows.zip** from the [latest release](https://github.com/ajozefczak/saga-player/releases/latest).
2. Extract the whole archive and run `Saga\Saga.exe`.
3. Sign in to your Jellyfin server.

Later versions install from **Settings → Updates**. See [Install, update and troubleshoot](docs/INSTALL.md) for details.

### Connect your phone

1. Install [SAGA Mobile](https://github.com/ajozefczak/SAGA-Mobile) on an Android phone.
2. In Saga open **Settings → Jellyfin → Mobile remote** and choose **Enable for 2 hours**.
3. On the phone tap the computer icon, then enter the address and code.

Use trusted Wi-Fi only: the code and music travel over unencrypted local HTTP. Your Jellyfin address and token stay on the computer.

## Documentation

| | |
|---|---|
| [Features](docs/FEATURES.md) | Everything the player can do, in detail |
| [Install, update and troubleshoot](docs/INSTALL.md) | Setup, updates, logs |
| [Import from YouTube](docs/YOUTUBE-IMPORT.md) | Downloads and tagging |
| [Development](docs/DEVELOPMENT.md) | Running from source, tests, builds, security model |
| [Changelog](CHANGELOG.md) | What changed in each version |

## Feedback

Found a bug or missing something? [Open an issue](https://github.com/ajozefczak/saga-player/issues/new/choose).

Saga is an independent project and is not affiliated with Jellyfin or YouTube.

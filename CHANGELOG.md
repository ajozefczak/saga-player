# Changelog

Every push to `main` publishes a tested build on the [releases page](https://github.com/ajozefczak/saga-player/releases). This file lists what changed between versions.

## Unreleased

- **Search by lyrics.** Type a line you remember in the search box and Saga finds the song. Works with the lyrics stored in Jellyfin and never contacts another service.

## 2.7

- **Pair SAGA Mobile.** Control playback from the [Android app](https://github.com/ajozefczak/SAGA-Mobile) over local Wi-Fi, let it copy music from Jellyfin and keep favorites in sync.
- **Updates inside the app.** Settings → Updates checks, verifies and installs the current build. No GitHub account or command line needed.
- **Interactive vinyl.** In the Listening Room, grab the exposed vinyl edge and drag the record out of its sleeve onto the turntable. The turntable highlights a valid drop. Releasing elsewhere, pressing Escape or losing window focus returns the record without changing playback. Mouse, touch and pen use the same gesture. **Pull out record** and **Place on turntable** remain keyboard-accessible alternatives. Reduced-motion preferences skip the landing animation.
- **Startup diagnostics.** Persistent launchers and logs that begin before the application loads.

## 2.6

- **Song Relationships** groups alternate recordings. Link covers, separate false matches, pick a preferred recording for Your Sagas or compare versions.
- **Music Videos & Saga TV** browses Jellyfin music videos and linked clips, with local video playlists, resume, automatic genre channels and custom stations.
- **Genres** turns library tags into illustrated collections with song playback and an on-demand TV channel.

## 2.5

- **Listening Room shelf fix.** Choosing the last record on the right of the shelf no longer pushes the whole room sideways and leaves an empty strip beside the sidebar. Only the shelf scrolls to centre the record.
- **Mini player is never cut off.** The mini player gets its full size every time it opens (pywebview could create it shorter than intended, and that short size was then remembered). If the content still needs more room, for example with Windows text scaling, the mini player grows upwards to fit.
- **Fixes from the code review** that had not reached the main line yet: closing Saga without a tray icon no longer leaves an invisible process; only one Saga runs at a time (a second launch brings the running window to the front); the yt-dlp self-update is checked against its SHA-256 checksum; file names avoid Windows reserved names and stay under MAX_PATH; large Jellyfin libraries load pages in parallel; long song lists render in chunks; search waits briefly while you type; the hidden mini player stops polling the main window; cancelling an import works after the download step; dependencies are pinned.

## 2.4

- **Smaller, adjustable tiles on Albums and Artists.** Album covers and artist portraits start smaller, so many more fit on screen. A *Size* control above the grid (− / + and five dots, from Tiny to Huge) changes the tile size instantly. Albums and Artists each remember their own size in this browser between sessions.

## 2.3

- **One layout for every library page.** Play queue, Albums, Artists, Favorites, Album shelf, Search your realm, Your Sagas and Listening journal now share the All songs layout: the same collection header with a short description and counts, the same content frame and, wherever songs are listed (Favorites, search results, mixes), the same track table with artwork, album, time, ♡ and ⋯.

## 2.2

- **All songs, aligned.** All songs now uses the same page layout as albums, playlists and Library care: a collection header, Play / Shuffle all, and the same track table with artwork, album links and a number column that grows for big libraries.
- **Music video fills the window.** Opening a music video expands Now Playing and the video takes all the free space between the toolbar and the playback controls. Double-click the video for full screen.
- **Video thumbnails.** The *Music video* card in the right-hand Now Playing panel shows a thumbnail: Jellyfin artwork (Primary, Thumb or Backdrop) when the video has it, otherwise a frame from the video itself, also for local files. The video picker shows thumbnails too.
- **Clickable credits.** In an album's credits (and in the Now Playing panel) choose a producer, composer or musician to open their page: every recording and release in your collection with their name, their roles, and Play / Shuffle. This uses Jellyfin's person metadata, so it only finds what your files or Jellyfin metadata contain; performer and album-artist names are matched too.
- **Smooth pause and resume.** Settings → Playback → *Smooth pause*: a short fade-out when you pause and a gentle fade-in when you resume (250, 500 or 900 ms). Off by default. Works for the play button, Space, media keys, the tray and the mini player.
- **Multiple monitors.** Saga remembers where the main window (including maximized) and the mini player were. If that monitor is gone at the next start, or is disconnected while Saga runs, the windows are moved onto a connected screen instead of staying out of reach.

## 2.1

- **Mini player and tray.** The header button (desktop app) shrinks Saga into a small always-on-top player at the bottom right: cover, title, seek bar, previous / play / next and volume. Closing the main window keeps music playing in the system tray. The tray icon menu has Open Saga, Mini player, Play/Pause, Next, Previous, Sleep timer and Quit; left-click opens Saga.
- **Sleep timer.** Moon button in the playback bar, in expanded Now Playing, in the Listening Room and in the tray menu: 15–90 minutes, a custom time, or the end of the current track. The last 20 seconds fade out, then playback pauses and the volume is restored.
- **Playlist suggestions.** Under every playlist, *Suggested for this playlist* ranks songs from your library by the artists, albums, genres and era already on the playlist, boosted by Jellyfin's Instant Mix when available. Each row has **＋ Add**, a play button and × to hide it; *More ideas* rotates through further candidates.
- **The Listening Room, second pressing.** Ambient light taken from the current record, a large hi-fi deck with spinning vinyl and a moving tonearm, a sleeve that slides its record out, one scrolling shelf (mouse wheel and arrow keys work) and a crate panel for what plays next. Drag and drop still works and every action has a button.
- Your Sagas and Listening journal now use the same plain page heading as the rest of the app.

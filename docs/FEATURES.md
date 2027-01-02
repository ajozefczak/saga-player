# Saga — expanded Now Playing
Run with Python 3: Windows: py start.py; macOS/Linux: python3 start.py.
Click the current track or the expand icon at the right of the playback bar.
Collapse with the top-right arrow or Escape. Playback continues unchanged.
Connect your Jellyfin server in settings. Local playback supports HTTP servers.

Library update:
- Sidebar icons occupy equal-width columns; labels align.
- Open a playlist and select Edit playlist to change its name, description, or cover.
- Cover uploads accept JPG, PNG, and WebP up to 5 MB.
- Jellyfin must permit metadata/image editing for descriptions and covers.
- Select Artists or click an artist name to see library albums, songs, and available biography/genres.
- Artist pages show only content in your Jellyfin library, not Spotify's catalog.

Validation: request-level tests cover playback, metadata preservation, image uploads,
permission failures, and artist requests. Browser and live-server behavior need validation
with your Jellyfin server.

Artist stage update:
- Wide band backdrop and large artist name (Jellyfin backdrop first, artist portrait fallback).
- Your most played uses your Jellyfin play counts; favorites/exploration appear without history.
- Latest in your library highlights the newest dated album; Still to discover highlights an unplayed song.
- Discography is oldest to newest by release date/year, with a newest-first toggle and undated albums last.
- Play artist, shuffle artist, all songs, biography and genres are included.
- Add a backdrop to the artist in Jellyfin if the banner has no photo.

Listening update:
- Expand Now Playing, then select Lyrics. Synced lyrics highlight and seek on click; plain lyrics remain readable. Auto-scroll can be turned off.
- Lyrics come from Jellyfin's /Audio/{id}/Lyrics endpoint. Missing lyrics or unsupported servers show a clear empty state and retry option.
- Open Play queue to drag upcoming tracks, move them with arrow buttons, remove them, or clear upcoming tracks. The currently playing track stays in place.
- Song options include Play next. Shuffle rearranges upcoming tracks so the visible queue reflects playback order.
- Save as playlist snapshots the full queue into a new private Jellyfin playlist. The session queue itself stays local to Saga.
- Album pages load full metadata and show artwork, release date, duration, disc/track order, genres, labels/studios and credits supplied by Jellyfin.
- Existing playback, artist, playlist and authentication request tests plus listening-feature tests pass. Browser and live-server testing are still required.

Discovery update:
- Advanced search groups artists, albums, songs and playlists, with accent-insensitive word matching, genre/year filters and sort options. Song metadata can inherit album genre/year. Artist filters match their releases. Results expand in batches of 20.
- Lyrics search: type a line you remember and matching songs appear under Lyrics with the line that matched. Exact phrases come first, then songs with all the words in one or two neighbouring lines. Saga reads the lyrics from your Jellyfin server in the background after the library loads and keeps a copy in this browser, per server and account. Songs without lyrics in Jellyfin cannot be found this way; the search page shows how many are covered. Lyrics edited outside Saga are read again after 30 days.
- Your Sagas: On Repeat (known play counts), Forgotten Favorites (unplayed or 30+ days since last known play), Unheard Chapters (no recorded play). Each mix has up to 50 tracks. Play, queue, or save a snapshot as a private Jellyfin playlist.
- Listening journal: recent Jellyfin/local plays, recently played albums, browser-recorded sessions, monthly top songs and continue-album shortcuts.
- Detailed journal entries are stored only in this browser, scoped to Jellyfin server and user, capped at 1,000 sessions. Clearing browser data removes them. Different localhost ports and the hosted app have separate browser storage. No token or password is stored in the journal.
- Monthly stats use qualifying sessions that started in that month in the browser's local timezone, not historical lifetime counts from Jellyfin. A qualified session is 30 seconds or half a shorter track. Seeking does not count as listening.
- Existing history is not invented. Continue-album shortcuts use positions recorded by Saga in this browser.

Now Playing appearance:
- Expand Now Playing to access Warm theme, Hide controls when idle, Lyrics, Music video, and Full screen in one toolbar.
- Warm theme adds amber colors to artwork, lyrics, and video views. Theme and idle-control preferences are remembered in this browser.
- Idle controls fade after 3.5 seconds during playback. Mouse movement, touch, keyboard input, or pausing reveals them. Keyboard-focused controls and open dialogs stay visible.
- Full screen uses the browser fullscreen API when available. Collapsing the player exits fullscreen entered by Saga, without restarting audio.

## Collection tools
Now Playing → Lyrics → Import lyrics uploads UTF-8 `.lrc`, `.elrc`, or `.txt` files (up to 1 MB) to the selected song on Jellyfin. Preview the file and confirm the named song before uploading. Existing lyrics may be replaced. Timed files follow line timing; TXT has no automatic timing. Server support, writable media storage, and editing permission are required.

Album pages have Add / edit shelf. Pin records, mark Listen soon, and keep personal notes. Album shelf is browser-local and separated by Jellyfin server/account; clearing browser data removes it.

Open a playlist → Cover workshop to create a 1024×1024 PNG using a rune seal or up to four album covers, three palettes, and your own title/inscription. Download PNG or save it as the playlist cover in Jellyfin. Missing artwork uses palette tiles; image editing permission is required to save.

## Release layout
Album and single detail pages use a large cover/title header, compact play/queue/shelf toolbar, full-width track list, and liner notes below the tracks. “Your plays” shows Jellyfin user play counts, with a dash when unavailable. Disc headings appear only on multi-disc releases. The introductory Saga banner appears only while disconnected.

## Resizable sidebar
Drag the sidebar’s right edge to resize it. Below 160 px it collapses to a 72 px rail with the Saga logo, navigation icons, and playlist covers. Hover icons/covers to see their names. Double-click the divider (or press Enter while it is focused) to toggle expanded/compact mode; arrow keys resize and Home/End choose the minimum/maximum width. Your chosen width is remembered in this browser. Missing playlist covers use rune tiles. Release pages now fill the complete content width.

Playlist pages now share the full-width album layout: large cover and title, description and duration, compact play/edit/add/cover controls, and a track list with thumbnails, album links, favorites, and the existing song menu.

## Music videos in expanded Now Playing
Expand Now Playing and choose **Music video**. Search your Jellyfin MusicVideo/Video library or select a local video file, then link it to the current song.

- **Song audio + synced video:** the video is muted and follows the song’s play/pause and seek position. Adjust Offset in seconds for introductions; video time equals song time plus the offset. Positive values skip the video intro. A timing offset cannot align different edits or performances throughout their entire length.
- **Video audio:** the song pauses and the video supplies both picture and sound. The usual play/pause, seek, volume, next, and previous controls operate on this mode. Switching back resumes the song at the corresponding position.
- Choosing another song or disconnecting releases the old video. Closing video mode or selecting Lyrics returns to song audio.
- Jellyfin video links and offsets are stored per server/account in this browser, not in Jellyfin metadata. Local files stay on your device and need selecting again after reload.
- Videos use direct playback. Browser-compatible H.264/AAC MP4 or WebM is recommended; unsupported codecs/containers require conversion before use. Jellyfin access permissions and the same HTTPS/CORS constraints as music still apply. No YouTube embedding or video transcoding is included.
- In Video audio mode, Jellyfin video playback is reported for linked server videos; the song’s listening journal is paused. Synced video with song audio continues normal song reporting.

## Application themes
Open **Settings** using the gear in the sidebar or header. Under **Layout**, customize Sanctuary or set the sidebar width and icons-only mode. **Jellyfin** manages your server and concert library. **Updates** checks for a new build on Windows. Use **Appearance** to choose Forest (original), Ember (warm copper), Frost (blue), Amethyst (violet), or Midnight (muted navy). Each card applies immediately to navigation, album/playlist pages, dialogs, and the player without restarting playback. The choice is stored in this browser and restored before the interface loads. Selecting an application theme turns off the optional Now Playing Warm theme override; it can be enabled again separately.


## Album shelf, Library care and playlist sequencing

The Album shelf uses the standard library layout shared with Favorites: a compact page heading, count, filter buttons and normal page margins, followed by the album grid. Notes and the Listen soon filter remain available.

Library care is available in the sidebar. Refresh metadata checks reviews album artwork, release years, notes and artist information, and artist covers and biographies. Check lyrics runs an explicit three-request-at-a-time scan; failed checks are marked unavailable, and unchecked songs are never labeled missing. Stop scan retains completed checks. Edit details / cover saves album notes, release year, artist biography and images to Jellyfin with your account permissions. Song lyric imports use the existing supported-file uploader. Artist credits should be corrected in file tags or Jellyfin's metadata editor.

On a playlist, Sequence playlist opens a draft. Multi-select tracks and drag them before another row, or use Up, Down, To top and To bottom. Save order checks that Jellyfin's original order has not changed, moves unique playlist entries, then verifies the final order. A failed save may have completed some moves: Reload retrieves the server order before retrying. Closing discards unsaved changes; the playback queue is unchanged. Duplicate entries are labeled, and adding an existing song asks before adding another copy.

Validation includes VM regression checks for selection movement, distinct playlist-entry IDs, concurrent-change detection, failed and verified saves, account isolation and lyric-check states. Live Jellyfin integration still depends on server version, permissions and CORS.


## Equalizer
Open Settings → Playback → Equalizer, or Equalizer in expanded Now Playing. Enable it to adjust ten bands (31 Hz–16 kHz), choose Flat, Bass boost, Treble boost, Vocal, Rock or Acoustic, and adjust the preamp. Reset to flat clears the curve and preamp; switching off retains your curve. Settings persist in this browser. Automatic headroom measures the combined EQ curve and reduces output by its peak boost plus a 1 dB margin.

EQ processes song audio, including Song audio + synced video; a video's own soundtrack stays unprocessed. First activation may briefly reload the current stream at its saved position. Jellyfin streams need CORS permission for browser audio processing. If processing fails, Saga disables EQ and retries normal audio while preserving the playback queue and volume. Unsupported browsers keep normal playback.


## Now Playing side panel
The right-hand Now Playing panel opens when you start music on desktop. Use the panel icon in the header to reopen or hide it; your choice is remembered. It shows large artwork, track and album links, a Jellyfin favorite button, a three-line lyrics preview, the song's linked video, artist biography and artwork, credits and Up next. Timed lyrics follow playback and can be clicked to seek. Show all opens expanded lyrics; clicking the cover opens expanded Now Playing.

Artist information and credits come from Jellyfin; missing metadata is shown honestly. Music video links use the existing Jellyfin/local video picker. The panel docks when enough room remains for the library, and becomes an overlay on narrow windows or with a wider navigation sidebar. Expanded Now Playing hides the panel until you collapse it. Closing it does not stop playback.


## Playback inspector and cover colors
Open Playback inspector from Settings → Playback, Audio info in the playback bar, the info button in the side panel, or Playback info in expanded Now Playing. It separates Jellyfin's source codec/container, audio bitrate, sample rate, bit depth and channels from the current playback route and EQ state. Source versions are matched using the current device's session when available. Missing values stay “Not reported”; MP3's 192 kbps target is labeled as requested rather than measured. Browser processing sample rate is shown separately and does not claim to be the audio device's output format. Refresh fetches updated server metadata; track/mode changes invalidate old responses. A local video's unexposed codec details remain unknown, and its audio bypasses EQ.

Artwork colors are on by default and can be toggled in Settings → Appearance or expanded Now Playing. Saga samples covers locally. The player and side panel follow the playing track, while album pages use the cover of the album you are browsing. Your chosen theme supplies text, controls, and the fallback when artwork is missing, unreadable, or blocked by CORS. Warm Now Playing mode takes precedence for the expanded player. Color settings are remembered in this browser.

The side-panel artist image has its own foreground layer, fixing the inherited negative stacking order. An unavailable backdrop retries the artist's primary image; if both fail, a compact unavailable message replaces the empty image area.


## Listening Room — first pressing
The navigation is grouped into Listen, Your music, Explore and Tools. Listen → Listening Room opens a tactile 2D record room, using actual album covers. Browse twelve sleeves at a time, search by album or artist, or filter to pinned albums. Pick a sleeve and flip it for its track list. Drag sleeves to rearrange the shelf; Move on shelf buttons provide the same action without dragging. Layout and selection are saved per Jellyfin account in this browser.

Place a sleeve on the turntable to play its full album in disc/track order. This replaces the current album's remaining tracks while keeping upcoming crate records. Add to crate appends the album to the real session queue. The crate groups contiguous upcoming tracks by album, excluding the remaining tracks of the album currently on the turntable. Move, remove or start queued records using its controls; changes are reflected in Play queue. The crate itself is not a separately saved playlist.

Playback uses the existing player, EQ and Jellyfin reporting. The vinyl spins only during song playback; reduced-motion preferences disable animation. Every drag action also has a button, and sample sleeves can be explored before connecting. This first version focuses on shelves, sleeves, a turntable and queue; it does not add room decoration or a separate 3D navigation system.

## Canvas — silent video loops

Expand Now Playing and select **Canvas**. Use the linked music video or choose another Jellyfin video or local file. While watching a music video, **Create Canvas** starts the selection at the current video position. Adjust Start (including 0.1-second steps) and Length (1–8 seconds), preview the square crop, then choose **Save Canvas**. Reopen Canvas to edit or remove the loop. Closing without saving discards changes.

The loop replaces the cover in both expanded Now Playing and the right sidebar. The sidebar uses a dimmed portrait crop with track details over the video. The loop pauses with the song, and yields to the full music video. The original cover remains available if the clip cannot load. Canvas never changes the linked video or its sync offset. Jellyfin selections are saved per account and song on this device. Local files work for the current session only. Saga streams the selected source without creating a separate video file.

## Sanctuary

Select **Customize** on the home page to show, hide or reorder Record of the day, Recently played, Recently added albums, Your playlists, Favorite songs, Album shelf and From your library. Save applies the layout on this device for the current Jellyfin server and user. Sample mode uses a separate layout. Restore defaults takes effect after Save. Empty sections are skipped.

The daily record rotates at local midnight on the next visit. Recently played combines Jellyfin play dates and qualified Listening journal entries. Playing a song starts a queue from its section.

## Canvas Studio 2.0 and page history

In expanded Now Playing select **Canvas**, or use **Create Canvas** while watching a linked video. The filmstrip represents the source video. Drag its highlighted area or handles; use the sliders and ±0.1 s controls for precision. Choose Square or Side panel to set independent crop positions, then adjust brightness, contrast, saturation and loop style. Reverse playback uses repeated seeks and depends on decoder and server speed. Crossfade blends into the opening frame.

Save the first Canvas, reopen Studio and select **Add Canvas**. **Video start** selects footage. **Starts in song** sets the switch time in minutes:seconds (e.g. 1:15). In Timeline mode each loop plays until the next cue, including after seeking. Before the first cue the normal cover is visible. Random per play chooses one clip instead. Save each clip before switching. Local files are session-only. Tools → Canvas Gallery manages saved clips without playing the associated song.

Undo/redo in Studio applies to the current draft (Ctrl+Z, Ctrl+Y or Ctrl+Shift+Z). Back/forward in the top left (Alt+Left/Right) navigates the current account's page history without affecting playback.

## Saga 2.6

**Song Relationships.** Use the song menu → Other versions, the count beside the artist on album and song rows, the right panel or the expanded player. Titles with common live, remaster and acoustic suffixes are matched by lead artist; matching MusicBrainz recording IDs also connect tracks. Search in the dialog to link a cover, use Separate to detach a recording, or star a preferred version for automatic mixes. Playing a related version replaces the current queue slot at approximately the same percentage of its duration. Advanced search can collapse matches. These choices do not edit Jellyfin files.

**Music Videos.** Uses Jellyfin MusicVideo items plus videos explicitly linked to songs. Browse by artist, recently added, live or continue watching. Hover to preview. Use + on a Jellyfin video to add it to a local video playlist. Play all follows the filtered order. Video playlists, progress, version relationships and My Channel rules are stored on this device for the current server and account. Local file links expire when the app is closed.

**Saga TV.** Music Videos builds up to eight channels from the most represented genres, starting at three distinct entries per channel. Metal and rock subgenres are grouped by family; soundtrack and film score tags feed Cinema. Choose Settings → Jellyfin → Refresh music videos to reload the library. Create channel saves a named station with optional genre, artist, year range, video-only and live filters. Edit lets you change or delete saved channels. Existing My Channel preferences appear under Your channels. Channel settings are local to the current Jellyfin account and server. Channels shuffle and repeat. TV pauses the regular player and uses its own playback window. Videos use the original stream and require compatible codecs. Tracks without a playable video use song audio, saved Canvas cues or animated artwork. TV is separate from the regular playback queue, listening journal and equalizer.

**Genres.** Song tags take priority, with album tags as fallback. Select a genre to see its albums and songs, play its tracks or watch a channel from that genre.

## Saga Live

1. Create a dedicated Jellyfin video library (for example **Concerts**), add a folder containing one video per performance and scan it. Use a title such as “Artist - Show” if no artist metadata is available. Verify the account can see the recordings.
2. In Saga open **Settings → Jellyfin → Concert library**, choose that library and save. After a scan, use **Refresh concerts** or **Refresh music videos** in Settings → Jellyfin. The library is separate from ordinary music videos. Saga reads Movie, Video and MusicVideo entries.
3. Open a concert to watch or resume it. Video uses direct playback; container and codecs must work in the player. Audio only requests audio from Jellyfin and falls back to playing the original stream with video hidden if unavailable or not seekable.
4. Open **Setlist Studio**. Start from Jellyfin chapters, add markers with M during playback, or import a UTF-8 TXT file with one timestamp and title per line:

```text
00:00 Intro
01:32.500 First song
01:04:30 Encore
```

Check names, mark spoken intervals as Speech and save. A segment ends at the next marker or the end of the video. TXT export contains times and titles only. Edits do not change Jellyfin files. Saved Song, Encore and Instrumental segments and explicitly linked bookmarks with known ends can appear in Saga TV. TV keeps full videos and live parts separate: starring a performance does not replace the song’s regular video in the channel lineup. Link a song to its studio recording for lyrics and Canvas.

Queue individual performances or the musical parts of the whole set. Save a concert queue as a separate playlist. Positions, journal, favorites, setlists and concert playlists are local to this device, server and account.

## Saga TV · On air

Open Music Videos → TV Guide. Channel numbers follow the current lineup. Use Up/Down, digits, or the channel buttons. **From start** replays this slot, **Live** returns to wall-clock time. Pausing or seeking leaves live mode. PiP is available for videos when supported by the host. A change of media may end PiP.

The guide and player use the same local-day schedule, even when Saga is closed. No background playback is needed. Broadcast history reconstructs the previous 24 hours from today's library and rules; changes can alter it. The day resets at local midnight. Missing durations use 3:30. Failed media can fall back to audio or advance into replay.

**Video source preference** in Channel Studio applies after filters and source weights. Automatic channels and channels without a saved preference use **Prefer official, fallback to live**: regular music video, then a linked concert part, then Canvas/audio. **Prefer live performances** swaps the first two. **Official videos only** excludes audio and concert parts. “Official” means a regular video, not verified publisher status. **Mix all versions** keeps the original rotation of regular videos, concert parts and audio-only tracks. Standalone concert parts remain eligible unless concerts are excluded. A live fallback uses the actual concert soundtrack and segment duration. Your player’s ★ does not change this channel setting.

In Channel Studio separate artists with semicolons. Select a default programme, then optionally enter daily changes, one per line:

    0 Rotation
    16 New Arrivals
    18 Artist Takeover
    19 Battle of the Bands
    20 The Countdown
    21 Live After Dark
    23 Midnight Cinema

Changes begin after the current track. Festival Weekend uses concert or festival material on Saturdays and Sundays. Unplugged and Midnight Cinema use metadata. Through the Years follows one artist, Forgotten Gems favours low play counts. Unsupported selections fall back to Rotation. Rotation weights are relative; zero excludes a source. Artist spacing is best effort. A station break is a library video every sixth slot.

**Remote** → Enable phone remote starts a separate temporary HTTP listener on a private IPv4 interface. Only use on trusted Wi-Fi: traffic including the code is unencrypted. Open the displayed URL in a phone browser and enter the code. Commands are limited to channel up/down, pause/resume, replay, live and retro. Close Remote or TV to disconnect; the listener expires if Saga stops polling. Windows Firewall may block connections.

**Settings → Jellyfin → Mobile remote** pairs SAGA Mobile. With *Let the paired phone download music* ticked, the phone can also copy songs, covers, tags and playlists from the signed-in Jellyfin library, and favorites sync both ways. Saga relays the files, so the Jellyfin address and token stay on this computer. Codecs the phone cannot play are converted to 320 kbps MP3 by Jellyfin. Files, like the pairing code, travel over unencrypted local HTTP. Stop remote ends a transfer at once; the phone resumes it after pairing again.

## Concert archive and Dream Concert

Concerts → Timeline & map filters shows by artist and tour. Edit Concert memories on a recording to supply the tour, date, venue, audience size, vocals, signed decimal latitude/longitude, rating, notes and pictures. The map is schematic. **Find on map** works offline: type a saved venue or street address, choose an approximate city center from the built-in list, or paste a decimal pair or a full map URL with coordinates. Select a result and save the memory to reuse it on this account. Map view centers are labeled separately from markers. New street addresses and shortened links cannot be resolved offline; use manual coordinates for exact pins. Posters, tickets and photos are resized and stored in local IndexedDB; metadata, plays and bookmarks use local storage for this account. No uploads to Jellyfin. Extras depend on Jellyfin special features.

Song Relationships and Music video share one list of videos and live performances for each track. Linking a video through the player sets it as the default. Adding a performance or video in Relationships keeps the existing default. Choose ★ in Relationships or the expanded player to set a default. Switch videos temporarily in the side panel or expanded player. Each video keeps its own sync offset. Unlink removes the relationship from both places; local files last only for this session. Bookmarks inside a part select that entire part; without chapters they run to the next bookmark or recording end.

Use Versions in the setlist or Live Performance Explorer under Song Relationships. Explicit song links take precedence over matching title and artist. Live Essentials counts played musical sections after ten seconds or half a short performance. Watch or resume a concert directly. Open Playback in the player to choose Video + audio or Audio only. Immersive view collapses the setlist and hides controls during playback. Full concert includes speeches, intros and crowd sound. When a setlist contains both music and non-musical markers, the player offers Music only. This skips non-musical sections, including when seeking or stepping backwards. Use Setlist Studio to label sections first. Each new playback starts in Full concert. Multi-track playback depends on native audio track support or a compatible Jellyfin stream; unsupported selections revert to the original.

Dream Concert starts with your concert queue. Add and reorder segments, upload a poster, choose cuts or fades, and optionally include subsequent sections marked Audience. The result is a local playlist, not a rendered video.

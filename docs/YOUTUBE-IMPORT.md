# Import from YouTube

Sidebar → Tools → **Import from YouTube**.

1. Open *Download settings* once and choose the folder that your Jellyfin music library scans (format MP3/M4A/Opus/FLAC and quality are there too).
2. Paste a video or playlist link and press **Analyze**.
3. Tags are guessed from the video (artist, title, year; "Artist - Title" and YouTube Music "Topic" channels are understood). Edit any field by hand, or press **Find online…** to pick the right release from the iTunes catalogue (fills album, year, genre, track and a proper cover). With *Fill missing album, year and genre* enabled, confident matches are applied automatically at download time. Your own values are never overwritten.
4. Press **Download**. Files are converted, tagged (ID3 / MP4 / Vorbis, with cover) and saved as `Artist/Album/NN - Title.ext`.
5. When the queue finishes Saga asks Jellyfin to rescan (`/Library/Refresh`) and reloads your library. This needs a Jellyfin administrator account; otherwise Jellyfin finds the files on its next scheduled scan. If Jellyfin runs on another computer, pick a shared/mapped folder it can read.

If YouTube changes and downloads start failing, use **Update yt-dlp** in the same panel and restart Saga. The update is checked against yt-dlp's published SHA-256 checksum before it is kept; if an updated copy ever fails to load, Saga sets it aside as `yt-dlp.broken` and falls back to the bundled version.

Only download content you have the right to download.

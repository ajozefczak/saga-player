"""Read access to the signed-in Jellyfin library for a paired phone.

The paired phone only ever talks to tv_remote's listener. This module makes the Jellyfin requests, so the
server address and access token never leave the computer. The one write it allows is the favorite flag.
"""
from __future__ import annotations

import json
import re
import urllib.error
import urllib.parse
import urllib.request

PAGE = 500
# Codecs the phone's WebView player can decode. Everything else is converted to MP3 by Jellyfin.
PLAYABLE = {"mp3", "flac", "aac", "opus", "vorbis", "pcm_s16le", "pcm_s24le"}
ID = re.compile(r"[0-9a-fA-F-]{32,36}")


class SyncError(Exception):
    def __init__(self, status: int = 502) -> None:
        super().__init__(status)
        self.status = status


class _SameHost(urllib.request.HTTPRedirectHandler):
    """urllib repeats the Authorization header after a redirect; never hand it to another host."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if urllib.parse.urlsplit(newurl).hostname != urllib.parse.urlsplit(req.full_url).hostname:
            raise SyncError
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_opener = urllib.request.build_opener(_SameHost)


def track(item: dict) -> dict:
    """The fields the phone stores for one song."""
    source = (item.get("MediaSources") or [{}])[0]
    codec = next((s.get("Codec") for s in source.get("MediaStreams") or [] if s.get("Type") == "Audio"), "") or ""
    artists = item.get("Artists") or []
    image = item["Id"] if (item.get("ImageTags") or {}).get("Primary") else (
        item.get("AlbumId") if item.get("AlbumPrimaryImageTag") else None)
    return {
        "id": item["Id"],
        "name": item.get("Name") or "",
        "artists": artists or [item.get("AlbumArtist") or ""],
        "albumArtist": item.get("AlbumArtist") or "",
        "album": item.get("Album") or "",
        "albumId": item.get("AlbumId") or "",
        "track": item.get("IndexNumber") or 0,
        "disc": item.get("ParentIndexNumber") or 0,
        "year": item.get("ProductionYear") or 0,
        "genre": (item.get("Genres") or [""])[0],
        "ms": (item.get("RunTimeTicks") or 0) // 10000,
        "size": source.get("Size") or 0,
        "convert": codec.lower() not in PLAYABLE,
        "image": image,
        "imageTag": (item.get("ImageTags") or {}).get("Primary") or item.get("AlbumPrimaryImageTag") or "",
        "favorite": bool((item.get("UserData") or {}).get("IsFavorite")),
    }


class Library:
    def __init__(self, server: str, user: str, token: str) -> None:
        parts = urllib.parse.urlsplit(server)
        if parts.scheme not in ("http", "https") or not parts.hostname or not ID.fullmatch(user) \
                or not re.fullmatch(r"[\x21-\x7e]{8,512}", token) or '"' in token:
            raise ValueError("Sign in to Jellyfin before enabling music sync.")
        self.base = server.rstrip("/")
        self.user = user
        self.auth = f'MediaBrowser Client="Saga", Device="Saga phone sync", DeviceId="saga-phone-sync", Version="1", Token="{token}"'

    def open(self, path: str, query: dict | None = None, method: str = "GET", headers: dict | None = None):
        url = self.base + path + ("?" + urllib.parse.urlencode(query) if query else "")
        request = urllib.request.Request(url, method=method, headers={"Authorization": self.auth, **(headers or {})})
        try:
            return _opener.open(request, timeout=30)
        except urllib.error.HTTPError as exc:
            exc.close()
            # A Jellyfin sign-in problem must not look like a wrong pairing code to the phone.
            raise SyncError(exc.code if exc.code in (404, 416) else 502) from exc
        except (OSError, ValueError) as exc:
            raise SyncError from exc

    def _json(self, path: str, query: dict) -> dict:
        with self.open(path, query) as response:
            return json.load(response)

    def tracks(self, start: int) -> dict:
        data = self._json(f"/Users/{self.user}/Items", {
            "IncludeItemTypes": "Audio", "Recursive": "true", "SortBy": "AlbumArtist,Album,ParentIndexNumber,IndexNumber,SortName",
            "Fields": "Genres,MediaSources", "StartIndex": start, "Limit": PAGE})
        items = data.get("Items") or []
        return {"total": data.get("TotalRecordCount") or 0, "next": start + len(items), "items": [track(i) for i in items]}

    def playlists(self) -> dict:
        found = self._json(f"/Users/{self.user}/Items", {"IncludeItemTypes": "Playlist", "Recursive": "true", "SortBy": "SortName"})
        result = []
        for playlist in found.get("Items") or []:
            entries = self._json(f"/Playlists/{playlist['Id']}/Items", {"UserId": self.user})
            result.append({"id": playlist["Id"], "name": playlist.get("Name") or "",
                           "items": [e["Id"] for e in entries.get("Items") or [] if e.get("Type") == "Audio"]})
        return {"items": result}

    def audio(self, item: str, convert: bool, byte_range: str = ""):
        if convert:
            return self.open(f"/Audio/{item}/stream.mp3", {"audioCodec": "mp3", "audioBitRate": 320000, "static": "false"})
        return self.open(f"/Audio/{item}/stream", {"static": "true"}, headers={"Range": byte_range} if byte_range else None)

    def image(self, item: str):
        return self.open(f"/Items/{item}/Images/Primary", {"maxWidth": 600, "quality": 85, "format": "Jpg"})

    def favorite(self, item: str, on: bool) -> None:
        self.open(f"/Users/{self.user}/FavoriteItems/{item}", method="POST" if on else "DELETE").close()

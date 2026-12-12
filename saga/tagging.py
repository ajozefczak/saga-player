"""Metadata guessing, online lookup (iTunes Search) and tag writing."""
from __future__ import annotations

import difflib
import json
import re
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

USER_AGENT = "Saga/2.0 (+local music manager)"
_NOISE = re.compile(
    r"[\(\[\{][^\)\]\}]*\b(official|video|audio|lyric|lyrics|visuali[sz]er|hd|hq|4k|remaster(ed)?|m/?v|clip|live)\b[^\)\]\}]*[\)\]\}]",
    re.I,
)
_TRAILING = re.compile(r"\s*[|｜]\s*.*$")
_INVALID = re.compile(r'[<>:"/\\|?*\x00-\x1f]')


def clean_title(text: str) -> str:
    text = _NOISE.sub("", text or "")
    text = _TRAILING.sub("", text)
    return re.sub(r"\s{2,}", " ", text).strip(" -–—_")


_RESERVED = {"CON", "PRN", "AUX", "NUL", *(f"COM{i}" for i in range(1, 10)), *(f"LPT{i}" for i in range(1, 10))}
MAX_SEGMENT = 120


def safe_name(text: str, fallback: str = "Unknown", limit: int = MAX_SEGMENT) -> str:
    """Make one path segment that Windows accepts: no invalid characters, no reserved device names,
    no trailing dot or space (also after truncation)."""
    text = _INVALID.sub("_", (text or "").strip())[:max(1, limit)].rstrip(". ")
    if not text:
        return fallback
    base, dot, rest = text.partition(".")
    if base.rstrip(" ").upper() in _RESERVED:  # Windows also refuses "AUX.mp3": mark the base name
        text = f"{base.rstrip(' ')}_{dot}{rest}"[:max(1, limit)].rstrip(". ")
    return text


def guess_metadata(info: dict[str, Any]) -> dict[str, Any]:
    """Derive tag values from a yt-dlp info dict (works for flat playlist entries too)."""
    title = info.get("track") or info.get("title") or ""
    artist = info.get("artist") or (info.get("artists") or [None])[0] or ""
    uploader = (info.get("uploader") or info.get("channel") or "").strip()
    if not artist:
        match = re.match(r"^\s*(.+?)\s+[-–—]\s+(.+)$", title)
        if match:
            artist, title = match.group(1), match.group(2)
        else:
            artist = re.sub(r"\s*(-\s*Topic|VEVO|Official)$", "", uploader, flags=re.I).strip()
    year = info.get("release_year") or ""
    if not year:
        date = str(info.get("release_date") or info.get("upload_date") or "")
        year = date[:4] if len(date) >= 4 and date[:4].isdigit() else ""
    return {
        "title": clean_title(title) or title.strip(),
        "artist": artist.strip(),
        "album": (info.get("album") or "").strip(),
        "albumArtist": "",
        "year": str(year or ""),
        "genre": "",
        "track": str(info.get("track_number") or ""),
    }


def _http_json(url: str, timeout: float = 12.0) -> Any:
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=timeout) as response:  # noqa: S310 - fixed https host
        return json.loads(response.read().decode("utf-8", "replace"))


def itunes_search(term: str, limit: int = 6) -> list[dict[str, Any]]:
    term = (term or "").strip()
    if not term:
        return []
    query = urllib.parse.urlencode({"term": term, "entity": "song", "limit": max(1, min(limit, 12))})
    data = _http_json("https://itunes.apple.com/search?" + query)
    results = []
    for item in data.get("results", []):
        art = item.get("artworkUrl100") or ""
        results.append({
            "title": item.get("trackName") or "",
            "artist": item.get("artistName") or "",
            "album": item.get("collectionName") or "",
            "albumArtist": item.get("artistName") or "",
            "year": (item.get("releaseDate") or "")[:4],
            "genre": item.get("primaryGenreName") or "",
            "track": str(item.get("trackNumber") or ""),
            "cover": art.replace("100x100bb", "600x600bb") if art else "",
        })
    return results


def _ratio(a: str, b: str) -> float:
    return difflib.SequenceMatcher(None, a.casefold().strip(), b.casefold().strip()).ratio()


def best_match(candidates: list[dict[str, Any]], artist: str, title: str) -> dict[str, Any] | None:
    """Return a candidate only when both artist and title are close to what we guessed."""
    best, best_score = None, 0.0
    for cand in candidates:
        t, a = _ratio(cand["title"], title), _ratio(cand["artist"], artist) if artist else 0.6
        score = min(t, a) if artist else t
        if t >= 0.82 and a >= 0.6 and score > best_score:
            best, best_score = cand, score
    return best


def download_bytes(url: str, limit: int = 8_000_000, timeout: float = 15.0) -> bytes:
    if not url.lower().startswith("https://"):
        raise ValueError("Only HTTPS images are accepted.")
    request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(request, timeout=timeout) as response:  # noqa: S310
        data = response.read(limit + 1)
    if len(data) > limit:
        raise ValueError("Image is too large.")
    return data


def _num(value: str) -> int | None:
    match = re.match(r"\d+", str(value or "").strip())
    return int(match.group()) if match else None


def write_tags(path: Path, meta: dict[str, Any], cover: bytes | None) -> None:
    """Write title/artist/album/year/genre/track and an optional JPEG cover."""
    import mutagen
    from mutagen.flac import FLAC, Picture
    from mutagen.id3 import APIC, ID3, TALB, TCON, TDRC, TIT2, TPE1, TPE2, TRCK, ID3NoHeaderError
    from mutagen.mp4 import MP4, MP4Cover
    from mutagen.oggopus import OggOpus
    import base64

    ext = path.suffix.lower()
    title, artist = meta.get("title", ""), meta.get("artist", "")
    album, album_artist = meta.get("album", ""), meta.get("albumArtist") or artist
    year, genre, track = meta.get("year", ""), meta.get("genre", ""), _num(meta.get("track", ""))

    if ext == ".mp3":
        try:
            tags = ID3(path)
        except ID3NoHeaderError:
            tags = ID3()
        for frame in ("TIT2", "TPE1", "TPE2", "TALB", "TDRC", "TCON", "TRCK", "APIC"):
            tags.delall(frame)
        if title: tags.add(TIT2(encoding=3, text=title))
        if artist: tags.add(TPE1(encoding=3, text=artist))
        if album_artist: tags.add(TPE2(encoding=3, text=album_artist))
        if album: tags.add(TALB(encoding=3, text=album))
        if year: tags.add(TDRC(encoding=3, text=str(year)))
        if genre: tags.add(TCON(encoding=3, text=genre))
        if track: tags.add(TRCK(encoding=3, text=str(track)))
        if cover: tags.add(APIC(encoding=3, mime="image/jpeg", type=3, desc="Cover", data=cover))
        tags.save(path, v2_version=3)
    elif ext in {".m4a", ".mp4"}:
        audio = MP4(path)
        audio["\xa9nam"], audio["\xa9ART"], audio["aART"] = [title], [artist], [album_artist]
        if album: audio["\xa9alb"] = [album]
        if year: audio["\xa9day"] = [str(year)]
        if genre: audio["\xa9gen"] = [genre]
        if track: audio["trkn"] = [(track, 0)]
        if cover: audio["covr"] = [MP4Cover(cover, imageformat=MP4Cover.FORMAT_JPEG)]
        audio.save()
    elif ext in {".flac", ".opus", ".ogg"}:
        audio = FLAC(path) if ext == ".flac" else OggOpus(path)
        for key, value in (("title", title), ("artist", artist), ("albumartist", album_artist),
                           ("album", album), ("date", str(year)), ("genre", genre),
                           ("tracknumber", str(track or ""))):
            if value:
                audio[key] = [value]
        if cover:
            picture = Picture()
            picture.type, picture.mime, picture.desc, picture.data = 3, "image/jpeg", "Cover", cover
            if ext == ".flac":
                audio.clear_pictures()
                audio.add_picture(picture)
            else:
                audio["metadata_block_picture"] = [base64.b64encode(picture.write()).decode("ascii")]
        audio.save()
    else:  # pragma: no cover - guarded by config validation
        audio = mutagen.File(path, easy=True)
        if audio is not None:
            audio["title"], audio["artist"] = [title], [artist]
            audio.save()

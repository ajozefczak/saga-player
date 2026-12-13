"""YouTube -> audio library pipeline built on yt-dlp, ffmpeg and mutagen."""
from __future__ import annotations

import hashlib
import logging
import os
import shutil
import subprocess
import sys
import threading
import time
import urllib.request
import uuid
import zipfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

from . import config, tagging
from .paths import data_dir

log = logging.getLogger("saga.ytdl")
ALLOWED_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtu.be"}
PLUGIN_ZIP = data_dir() / "plugins" / "yt-dlp"
UPDATE_URL = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp"
SUMS_URL = "https://github.com/yt-dlp/yt-dlp/releases/latest/download/SHA2-256SUMS"
MAX_PATH = 240  # stay under Windows' 260-character limit with room for " (n)" and the extension
_no_window = subprocess.CREATE_NO_WINDOW if sys.platform == "win32" else 0


def _bootstrap_ytdlp():
    """Prefer a user-updated yt-dlp zipapp over the bundled copy (YouTube changes often).

    If the updated copy cannot be imported (damaged file, or it needs modules that are not in the
    bundle), it is set aside as ``yt-dlp.broken`` and the bundled copy is used instead."""
    plugin = str(PLUGIN_ZIP)
    if PLUGIN_ZIP.is_file() and plugin not in sys.path:
        sys.path.insert(0, plugin)
        try:
            import yt_dlp  # noqa: WPS433
            return yt_dlp
        except Exception:  # noqa: BLE001
            log.exception("updated yt-dlp failed to load; falling back to the bundled copy")
            sys.path.remove(plugin)
            for name in [m for m in sys.modules if m == "yt_dlp" or m.startswith("yt_dlp.")]:
                del sys.modules[name]
            try:
                PLUGIN_ZIP.replace(PLUGIN_ZIP.with_name("yt-dlp.broken"))
            except OSError as exc:
                log.warning("could not set aside the broken yt-dlp: %s", exc)
    import yt_dlp  # noqa: WPS433
    return yt_dlp


yt_dlp = _bootstrap_ytdlp()


def ytdlp_version() -> str:
    try:
        from yt_dlp.version import __version__
        return __version__
    except Exception:  # pragma: no cover
        return "unknown"


def ffmpeg_path() -> str | None:
    found = shutil.which("ffmpeg")
    if found:
        return found
    try:
        import imageio_ffmpeg
        return imageio_ffmpeg.get_ffmpeg_exe()
    except Exception:
        return None


def validate_url(url: str) -> str:
    url = (url or "").strip()
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"} or (parsed.hostname or "").lower() not in ALLOWED_HOSTS:
        raise ValueError("Paste a YouTube video or playlist link (youtube.com, music.youtube.com or youtu.be).")
    return url


def _base_opts() -> dict[str, Any]:
    opts: dict[str, Any] = {"quiet": True, "no_warnings": True, "noprogress": True, "socket_timeout": 20,
                            "retries": 3, "nocheckcertificate": False}
    ffmpeg = ffmpeg_path()
    if ffmpeg:
        opts["ffmpeg_location"] = ffmpeg
    return opts


def fetch_info(url: str) -> dict[str, Any]:
    """Describe a video or playlist without downloading it."""
    url = validate_url(url)
    opts = {**_base_opts(), "extract_flat": "in_playlist", "skip_download": True}
    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=False)
    except yt_dlp.utils.DownloadError as exc:
        raise ValueError(_friendly_error(exc)) from exc
    if not info:
        raise ValueError("Nothing found at this link.")
    entries = list(info.get("entries") or []) if info.get("_type") == "playlist" else [info]
    items = []
    for entry in entries:
        if not entry:
            continue
        vid = entry.get("id")
        link = entry.get("webpage_url") or entry.get("url") or (f"https://www.youtube.com/watch?v={vid}" if vid else "")
        if not link.startswith("http") and vid:
            link = f"https://www.youtube.com/watch?v={vid}"
        thumb = entry.get("thumbnail") or ((entry.get("thumbnails") or [{}])[-1].get("url") if entry.get("thumbnails") else "")
        if not thumb and vid:
            thumb = f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"
        meta = tagging.guess_metadata(entry)
        if info.get("_type") == "playlist" and not meta["album"]:
            meta["album"] = ""
        items.append({"id": vid, "url": link, "title": entry.get("title") or meta["title"],
                      "uploader": entry.get("uploader") or entry.get("channel") or "",
                      "duration": entry.get("duration") or 0, "thumbnail": thumb, "meta": meta})
    return {"title": info.get("title") or "", "isPlaylist": info.get("_type") == "playlist", "items": items[:200]}


def _friendly_error(exc: Exception) -> str:
    text = str(exc)
    text = text.replace("ERROR: ", "").strip()
    low = text.lower()
    if "sign in" in low or "confirm you" in low:
        return "YouTube asks for sign-in or bot verification for this video. Try again later or update yt-dlp."
    if "private" in low or "unavailable" in low:
        return "This video is private or unavailable."
    if "urlopen error" in low or "getaddrinfo" in low or "timed out" in low:
        return "Could not reach YouTube. Check your internet connection."
    if "ffmpeg" in low or "ffprobe" in low:
        return "ffmpeg is missing or failed. Reinstall Saga or install ffmpeg."
    return text.splitlines()[0][:300] if text else "Download failed."


class Cancelled(Exception):
    pass


class JobManager:
    """Runs downloads in a small worker pool and exposes progress snapshots."""

    def __init__(self, workers: int = 2) -> None:
        self._pool = ThreadPoolExecutor(max_workers=workers, thread_name_prefix="saga-dl")
        self._jobs: dict[str, dict[str, Any]] = {}
        self._lock = threading.Lock()

    def submit(self, item: dict[str, Any]) -> dict[str, Any]:
        url = validate_url(item.get("url", ""))
        meta = {k: str(item.get("meta", {}).get(k, "") or "").strip()
                for k in ("title", "artist", "album", "albumArtist", "year", "genre", "track")}
        cover_url = str(item.get("coverUrl") or "").strip()
        if cover_url and not cover_url.startswith("https://"):
            cover_url = ""
        job = {"id": uuid.uuid4().hex[:12], "url": url, "status": "queued", "progress": 0.0, "message": "Waiting…",
               "title": meta["title"] or item.get("title") or url, "artist": meta["artist"], "path": "",
               "error": "", "created": time.time(), "cancel": False}
        with self._lock:
            self._jobs[job["id"]] = job
        self._pool.submit(self._run, job, meta, cover_url, bool(item.get("lookup", True)))
        return self.public(job)

    @staticmethod
    def public(job: dict[str, Any]) -> dict[str, Any]:
        return {k: v for k, v in job.items() if k not in {"cancel"}}

    def snapshot(self) -> list[dict[str, Any]]:
        with self._lock:
            return sorted((self.public(j) for j in self._jobs.values()), key=lambda j: j["created"])

    def cancel(self, job_id: str) -> bool:
        with self._lock:
            job = self._jobs.get(job_id)
            if job and job["status"] in {"queued", "downloading", "converting", "tagging"}:
                job["cancel"] = True
                if job["status"] == "queued":  # not started yet: the worker will skip it
                    job.update(status="cancelled", message="Cancelled")
                return True
        return False

    def clear_finished(self) -> None:
        with self._lock:
            for key in [k for k, j in self._jobs.items() if j["status"] in {"done", "error", "cancelled"}]:
                del self._jobs[key]

    def _set(self, job: dict[str, Any], **fields: Any) -> None:
        with self._lock:
            job.update(fields)

    def _run(self, job: dict[str, Any], meta: dict[str, str], cover_url: str, lookup: bool) -> None:
        cfg = config.load()
        work = data_dir() / "tmp" / job["id"]
        try:
            if job["cancel"]:
                raise Cancelled
            work.mkdir(parents=True, exist_ok=True)
            self._set(job, status="downloading", message="Downloading audio…")
            info = self._download(job, cfg, work)
            self._check_cancel(job)
            self._set(job, status="converting", progress=0.96, message="Preparing tags…")
            guessed = tagging.guess_metadata(info)
            for key, value in guessed.items():          # user-supplied values always win
                meta[key] = meta.get(key) or value
            chosen_cover = cover_url
            if lookup and cfg.get("auto_lookup") and not (meta.get("album") and meta.get("year") and meta.get("genre")):
                try:
                    match = tagging.best_match(tagging.itunes_search(f"{meta['artist']} {meta['title']}"),
                                               meta["artist"], meta["title"])
                except Exception as exc:  # network trouble must never fail the download
                    log.info("lookup failed: %s", exc)
                    match = None
                if match:
                    for key in ("album", "albumArtist", "year", "genre", "track"):
                        meta[key] = meta.get(key) or match.get(key, "")
                    chosen_cover = chosen_cover or match.get("cover", "")
            if not meta["album"]:
                meta["album"] = f"{meta['title']} - Single"
            if not meta["artist"]:
                meta["artist"] = "Unknown Artist"
            meta["albumArtist"] = meta["albumArtist"] or meta["artist"]
            audio = next((p for p in work.iterdir() if p.suffix.lower() == f".{cfg['audio_format']}"), None)
            if audio is None:
                raise RuntimeError("The converted audio file was not produced.")
            cover = self._cover(work, info, chosen_cover, cfg) if cfg.get("embed_cover") else None
            self._check_cancel(job)
            self._set(job, status="tagging", progress=0.98, message="Writing metadata…")
            tagging.write_tags(audio, meta, cover)
            self._check_cancel(job)  # last point before the file lands in the library
            final = self._place(audio, meta, Path(cfg["music_dir"]))
            self._set(job, status="done", progress=1.0, message="Added to library folder", path=str(final),
                      title=meta["title"], artist=meta["artist"])
        except Cancelled:
            self._set(job, status="cancelled", message="Cancelled")
        except Exception as exc:  # noqa: BLE001 - surface every failure to the UI
            log.exception("download failed")
            self._set(job, status="error", error=_friendly_error(exc), message="Failed")
        finally:
            shutil.rmtree(work, ignore_errors=True)

    @staticmethod
    def _check_cancel(job: dict[str, Any]) -> None:
        if job["cancel"]:
            raise Cancelled

    def _download(self, job: dict[str, Any], cfg: dict[str, Any], work: Path) -> dict[str, Any]:
        def hook(data: dict[str, Any]) -> None:
            if job["cancel"]:
                raise Cancelled
            if data.get("status") == "downloading":
                total = data.get("total_bytes") or data.get("total_bytes_estimate") or 0
                if total:
                    self._set(job, progress=min(0.9, data.get("downloaded_bytes", 0) / total * 0.9))
            elif data.get("status") == "finished":
                self._set(job, progress=0.92, message="Converting…", status="converting")

        def post_hook(_data: dict[str, Any]) -> None:  # called before and after each ffmpeg step
            if job["cancel"]:
                raise Cancelled

        post = {"key": "FFmpegExtractAudio", "preferredcodec": cfg["audio_format"]}
        if cfg["audio_format"] != "flac":
            post["preferredquality"] = cfg["audio_quality"]
        opts = {**_base_opts(), "format": "bestaudio/best", "noplaylist": True, "writethumbnail": True,
                "outtmpl": str(work / "%(id)s.%(ext)s"), "progress_hooks": [hook], "postprocessor_hooks": [post_hook],
                "postprocessors": [post], "restrictfilenames": True, "windowsfilenames": True}
        try:
            with yt_dlp.YoutubeDL(opts) as ydl:
                return ydl.extract_info(job["url"], download=True) or {}
        except Exception as exc:  # yt-dlp may wrap our Cancelled in DownloadError/PostProcessingError
            if job["cancel"]:
                raise Cancelled from exc
            raise

    def _cover(self, work: Path, info: dict[str, Any], cover_url: str, cfg: dict[str, Any]) -> bytes | None:
        source: Path | None = None
        if cover_url:
            try:
                source = work / "cover-online"
                source.write_bytes(tagging.download_bytes(cover_url))
            except Exception as exc:
                log.info("online cover failed: %s", exc)
                source = None
        if source is None:
            source = next((p for p in work.iterdir() if p.suffix.lower() in {".jpg", ".jpeg", ".png", ".webp"}), None)
        ffmpeg = ffmpeg_path()
        if source is None or not ffmpeg:
            return None
        out = work / "cover.jpg"
        cmd = [ffmpeg, "-y", "-loglevel", "error", "-i", str(source), "-vf",
               "crop='min(iw,ih)':'min(iw,ih)',scale=600:600", "-frames:v", "1", "-q:v", "3", str(out)]
        try:
            subprocess.run(cmd, check=True, timeout=60, creationflags=_no_window,
                           stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return out.read_bytes()
        except (subprocess.SubprocessError, OSError) as exc:
            log.info("cover conversion failed: %s", exc)
            return None

    _place_lock = threading.Lock()

    @staticmethod
    def _segments(meta: dict[str, str], library: Path, suffix: str) -> tuple[str, str, str]:
        """Artist, album and file stem, shortened evenly until the full path fits MAX_PATH."""
        track = tagging._num(meta.get("track", ""))
        raw = (meta["albumArtist"] or meta["artist"], meta["album"],
               f"{track:02d} - {meta['title']}" if track else meta["title"])
        budget = MAX_PATH - len(str(library)) - len(suffix) - len(" (99)") - 3  # three separators
        limit = tagging.MAX_SEGMENT
        while True:
            parts = tuple(tagging.safe_name(text, limit=limit) for text in raw)
            if sum(map(len, parts)) <= budget or limit <= 8:
                return parts  # type: ignore[return-value]
            limit -= 4

    @classmethod
    def _place(cls, audio: Path, meta: dict[str, str], library: Path) -> Path:
        artist, album, stem = cls._segments(meta, library, audio.suffix)
        folder = library / artist / album
        folder.mkdir(parents=True, exist_ok=True)
        with cls._place_lock:  # two workers must never pick the same free name
            target, n = folder / f"{stem}{audio.suffix}", 2
            while target.exists():
                target = folder / f"{stem} ({n}){audio.suffix}"
                n += 1
            shutil.move(str(audio), str(target))
        return target


def _expected_sha256(sums: str, name: str = "yt-dlp") -> str:
    """Pick the checksum of ``name`` out of yt-dlp's SHA2-256SUMS release file."""
    for line in sums.splitlines():
        parts = line.split()
        if len(parts) == 2 and parts[1].lstrip("*") == name and len(parts[0]) == 64:
            return parts[0].lower()
    raise RuntimeError("The yt-dlp release does not list a checksum for the update.")


def _fetch(url: str, timeout: float) -> urllib.request.addinfourl:
    request = urllib.request.Request(url, headers={"User-Agent": tagging.USER_AGENT})
    return urllib.request.urlopen(request, timeout=timeout)  # noqa: S310 - fixed https URL


def verify_update(path: Path, expected_sha256: str) -> None:
    """Raise unless ``path`` is a zip app with the published checksum."""
    digest = hashlib.sha256()
    with open(path, "rb") as handle:
        for chunk in iter(lambda: handle.read(1 << 20), b""):
            digest.update(chunk)
    if digest.hexdigest() != expected_sha256:
        raise RuntimeError("The downloaded yt-dlp does not match its published checksum. Try again later.")
    if not zipfile.is_zipfile(path):
        raise RuntimeError("The downloaded yt-dlp is not a valid zip application.")
    with zipfile.ZipFile(path) as archive:
        if "yt_dlp/__init__.py" not in archive.namelist():
            raise RuntimeError("The downloaded file does not contain yt-dlp.")


def update_ytdlp() -> str:
    """Download the official yt-dlp zipapp, verify it against SHA2-256SUMS and keep it for the next launch."""
    PLUGIN_ZIP.parent.mkdir(parents=True, exist_ok=True)
    with _fetch(SUMS_URL, 30) as response:
        expected = _expected_sha256(response.read(200_000).decode("utf-8", "replace"))
    tmp = PLUGIN_ZIP.with_suffix(".part")
    try:
        with _fetch(UPDATE_URL, 60) as response, open(tmp, "wb") as handle:
            shutil.copyfileobj(response, handle)
        verify_update(tmp, expected)
        os.replace(tmp, PLUGIN_ZIP)
    finally:
        tmp.unlink(missing_ok=True)
    return "yt-dlp was updated. Restart Saga to use the new version."

"""Opt-in Windows updates from the main branch of the public Saga repository."""
from __future__ import annotations

import hashlib
import json
import logging
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import threading
import zipfile
import urllib.request
import urllib.error

from .paths import FROZEN, VERSION, resource_dir

REPO = "ajozefczak/saga-player"
WORKFLOW = "saga-windows.yml"
LIMIT = 1024**3
log = logging.getLogger("saga.updates")
_lock = threading.Lock()
_pending = False


class UpdateError(Exception):
    pass


def github(path, output=None):
    url = f"https://api.github.com/repos/{REPO}/{path}"
    headers = {"User-Agent": "Saga-Desktop", "Accept": "application/octet-stream" if output else "application/vnd.github+json"}
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=headers), timeout=90 if output else 30) as response:
            if output is None:
                return json.load(response)
            received = 0
            while chunk := response.read(1024 * 256):
                received += len(chunk)
                if received > LIMIT:
                    raise UpdateError("Download too large.")
                output.write(chunk)
    except urllib.error.HTTPError as error:
        raise UpdateError(f"GitHub returned {error.code}. Check the latest main build and retry later.") from None
    except (urllib.error.URLError, TimeoutError):
        raise UpdateError("GitHub is unreachable. Check your connection.") from None


def candidate(installed):
    head = github("commits/main")["sha"]
    if not re.fullmatch("[0-9a-f]{40}", head):
        raise UpdateError("Unexpected GitHub revision.")
    if installed == head:
        return head, None
    runs = github(f"actions/workflows/{WORKFLOW}/runs?branch=main&head_sha={head}&per_page=10")
    run = next((r for r in runs["workflow_runs"] if r["head_sha"] == head and
                r["head_branch"] == "main" and r["event"] in ("push", "workflow_dispatch") and
                r["head_repository"]["full_name"] == REPO), None)
    if not run or run["status"] != "completed":
        raise UpdateError(f"No finished Windows build for {head[:8]} yet. Check GitHub Actions.")
    if run["conclusion"] != "success":
        raise UpdateError("The latest Windows build did not succeed. Your installation is unchanged.")
    release = github(f"releases/tags/main-{head}")
    asset = next((a for a in release["assets"] if a["name"] == "Saga-Windows.zip" and a["state"] == "uploaded"), None)
    if not asset:
        raise UpdateError("No current package. Run Saga Windows on main again in GitHub Actions.")
    if not re.fullmatch("sha256:[0-9a-f]{64}", asset.get("digest") or "") or not 0 < asset["size"] <= LIMIT:
        raise UpdateError("The package has no valid checksum or is too large.")
    return head, asset


def unpack(archive, target, head, asset):
    with archive.open("rb") as stream:
        if archive.stat().st_size != asset["size"] or "sha256:" + hashlib.file_digest(stream, "sha256").hexdigest() != asset["digest"]:
            raise UpdateError("Download verification failed. Please retry.")
    with zipfile.ZipFile(archive) as package:
        total = 0
        for member in package.infolist():
            name = member.filename
            parts = PurePosixPath(name).parts
            total += member.file_size
            if (total > LIMIT * 3 or not parts or parts[0] != "Saga" or "\\" in name or ":" in name or
                    stat.S_ISLNK(member.external_attr >> 16) or any(
                        part.endswith((" ", ".")) or re.fullmatch(r"(?i)(con|aux|prn|nul|com\d|lpt\d)(\..*)?", part)
                        for part in parts)):
                raise UpdateError("Unsafe or unexpected Windows package.")
            if member.is_dir():
                continue
            path = target.joinpath(*parts)
            path.parent.mkdir(parents=True, exist_ok=True)
            with package.open(member) as source, path.open("xb") as dest:
                shutil.copyfileobj(source, dest)
    root = target / "Saga"
    if not all((root / p).is_file() for p in ("Saga.exe", "_internal/web/index.html", "Run-Saga.cmd", "revision.txt")):
        raise UpdateError("Incomplete Saga package.")
    if (root / "revision.txt").read_text(encoding="ascii").strip() != head:
        raise UpdateError("The downloaded build is for another revision.")


def launch_helper(root, staging):
    system = Path(os.environ["SystemRoot"]) / "System32/WindowsPowerShell/v1.0/powershell.exe"
    code = (resource_dir() / "update.ps1").read_text(encoding="utf-8-sig")
    env = dict(os.environ, SAGA_PARENT=str(os.getpid()), SAGA_ROOT=str(root), SAGA_STAGE=str(staging))
    subprocess.Popen([str(system), "-NoProfile", "-NonInteractive", "-Command", code],
                     cwd=root.parent, env=env, creationflags=subprocess.CREATE_NO_WINDOW,
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def request(expected=None):
    global _pending
    if not FROZEN or sys.platform != "win32":
        return {"error": "Updates are available in the packaged Windows app."}
    if not _lock.acquire(blocking=False):
        return {"error": "Another update check is running."}
    try:
        if _pending:
            raise UpdateError("Restart already scheduled.")
        root = Path(sys.executable).resolve().parent
        revision = root / "revision.txt"
        installed = revision.read_text(encoding="ascii").strip() if revision.exists() else ""
        head, asset = candidate(installed)
        result = {"version": VERSION, "installed": installed[:8], "head": head, "available": bool(asset)}
        if not asset:
            return result
        result["mb"] = round(asset["size"] / 1024**2, 1)
        if expected is None:
            return result
        if expected != head:
            raise UpdateError("Main changed since your last check. Check again before installing.")
        if not (root / "_internal/web/index.html").is_file() or Path(sys.executable).name.lower() != "saga.exe":
            raise UpdateError("Install the complete portable Saga folder first.")
        stage = Path(tempfile.mkdtemp(prefix=".saga-update-", dir=root.parent))
        try:
            archive = stage / "update.zip"
            with archive.open("xb") as out:
                github(f"releases/assets/{int(asset['id'])}", out)
            unpack(archive, stage, head, asset)
            archive.unlink()
            launch_helper(root, stage)
            _pending = True
        except Exception:
            shutil.rmtree(stage, ignore_errors=True)
            raise
        return {"restart": True}
    except UpdateError as exc:
        return {"error": str(exc)}
    except Exception as exc:
        log.warning("Update failed: %s", type(exc).__name__)
        return {"error": "Update failed. Check disk space, folder permissions and GitHub access."}
    finally:
        _lock.release()

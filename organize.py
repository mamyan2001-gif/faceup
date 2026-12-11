#!/usr/bin/env python3
"""Name Immich face clusters, then upload each person's photos to Google Drive.

Import command (also available as ``python organize.py --import``)::

    immich-go upload from-folder \\
        --server=http://localhost:2283 \\
        --api-key="$IMMICH_API_KEY" \\
        --no-ui \\
        --include-extensions=.jpg,.jpeg,.png,.JPG,.JPEG,.PNG \\
        ./photos

Immich v2/v3 renamed the people routes. This script calls the live API:

* ``GET  /api/people``                         list clusters
* ``GET  /api/people/{id}/statistics``         photo count
* ``GET  /api/people/{id}/thumbnail``          sample face crop
* ``PUT  /api/people/{id}``                    set the name
* ``POST /api/search/metadata``                assets for one person
* ``GET  /api/assets/{id}/original``           download the original file
"""

from __future__ import annotations

import argparse
import io
import logging
import os
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
FACE_CROP_DIR = ROOT / "face-crops"
TOKEN_PATH = ROOT / "token.json"
CREDENTIALS_PATH = ROOT / "credentials.json"

WATCHED_QUEUES = (
    "thumbnailGeneration",
    "metadataExtraction",
    "faceDetection",
    "facialRecognition",
)
DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive"]
UPLOAD_PAUSE_SECONDS = 0.1
POLL_SECONDS = 5
IDLE_POLLS_AFTER_WORK = 6
IDLE_POLLS_IF_ALREADY_DONE = 4

log = logging.getLogger("organize")


class ImmichError(RuntimeError):
    pass


def load_env(path: Path) -> None:
    """Load KEY=VALUE lines. Existing process environment wins."""
    if not path.is_file():
        return
    for raw in path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        key = key.strip()
        value = value.strip().strip('"').strip("'")
        if key:
            os.environ.setdefault(key, value)


def require(name: str) -> str:
    value = os.environ.get(name, "").strip()
    if not value:
        raise SystemExit(
            f"Set {name} in {ROOT / '.env'} or the environment, then re-run."
        )
    return value


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description=(
            "Wait for Immich face clustering, name each cluster, and upload "
            "that person's photos into a Google Drive folder."
        )
    )
    parser.add_argument(
        "--import",
        dest="do_import",
        action="store_true",
        help="Import ./photos with immich-go before waiting for face jobs.",
    )
    parser.add_argument(
        "--skip-wait",
        action="store_true",
        help="Skip the face-job wait. Use on a re-run after clustering has finished.",
    )
    parser.add_argument(
        "--export-only",
        action="store_true",
        help="Do not prompt. Upload people who already have names.",
    )
    return parser.parse_args()


def load_libraries():
    try:
        import requests
        from google.auth.transport.requests import Request
        from google.oauth2.credentials import Credentials
        from google_auth_oauthlib.flow import InstalledAppFlow
        from googleapiclient.discovery import build
        from googleapiclient.errors import HttpError
        from googleapiclient.http import MediaIoBaseUpload
    except ImportError as exc:
        raise SystemExit(
            "Missing Python packages. From this directory run:\n"
            "  python3 -m pip install -r requirements.txt\n"
            f"({exc})"
        ) from exc
    return {
        "requests": requests,
        "Request": Request,
        "Credentials": Credentials,
        "InstalledAppFlow": InstalledAppFlow,
        "build": build,
        "HttpError": HttpError,
        "MediaIoBaseUpload": MediaIoBaseUpload,
    }


class Immich:
    def __init__(self, requests_mod, base_url: str, api_key: str):
        self.requests = requests_mod
        self.base_url = base_url.rstrip("/")
        self.session = requests_mod.Session()
        self.session.headers["x-api-key"] = api_key

    def _url(self, path: str) -> str:
        return f"{self.base_url}/api/{path.lstrip('/')}"

    def request(self, method: str, path: str, *, timeout: int = 60, **kwargs):
        try:
            response = self.session.request(
                method, self._url(path), timeout=timeout, **kwargs
            )
        except self.requests.RequestException as exc:
            raise ImmichError(f"{method} {path} failed: {exc}") from exc
        if response.status_code >= 400:
            detail = response.text[:500].replace("\n", " ")
            raise ImmichError(f"{method} {path} -> HTTP {response.status_code}: {detail}")
        return response

    def json(self, method: str, path: str, **kwargs):
        response = self.request(method, path, **kwargs)
        if not response.content:
            return None
        try:
            return response.json()
        except ValueError as exc:
            raise ImmichError(f"{method} {path} returned non-JSON") from exc

    def ping(self) -> None:
        try:
            response = self.session.get(self._url("/server/ping"), timeout=10)
        except self.requests.RequestException as exc:
            raise SystemExit(
                f"Cannot reach Immich at {self.base_url}. "
                f"Start it with 'docker compose up -d' and wait until it is healthy.\n{exc}"
            ) from exc
        if response.status_code >= 400:
            raise SystemExit(
                f"Immich at {self.base_url} answered HTTP {response.status_code} on /api/server/ping."
            )

    def list_people(self) -> list[dict]:
        people: list[dict] = []
        page = 1
        while True:
            data = self.json(
                "GET",
                "/people",
                params={"page": page, "size": 1000, "withHidden": "true"},
            )
            batch = (data or {}).get("people") or []
            people.extend(batch)
            if not (data or {}).get("hasNextPage"):
                break
            page += 1
        return people

    def photo_count(self, person_id: str) -> int:
        data = self.json("GET", f"/people/{person_id}/statistics") or {}
        try:
            return int(data.get("assets") or 0)
        except (TypeError, ValueError):
            return 0

    def save_face_crop(self, person_id: str) -> Path | None:
        FACE_CROP_DIR.mkdir(parents=True, exist_ok=True)
        destination = FACE_CROP_DIR / f"{person_id}.jpg"
        try:
            response = self.request("GET", f"/people/{person_id}/thumbnail", timeout=60)
        except ImmichError as exc:
            log.warning("No face crop for %s: %s", person_id, exc)
            return None
        destination.write_bytes(response.content)
        return destination

    def rename(self, person_id: str, name: str) -> None:
        self.json("PUT", f"/people/{person_id}", json={"name": name})

    def assets_for_person(self, person_id: str) -> list[dict]:
        """Every original Immich still associates with this person.

        ``GET /api/assets?personId=`` was removed. Search by ``personIds`` is
        the supported replacement and is what keeps a person folder from
        accidentally receiving the whole library.
        """
        found: list[dict] = []
        seen: set[str] = set()
        body: dict = {"personIds": [person_id], "size": 1000}
        while True:
            data = self.json("POST", "/search/metadata", json=body, timeout=120)
            items, cursor, next_page = _search_items(data)
            added = 0
            for item in items:
                asset_id = item.get("id")
                if not asset_id or asset_id in seen:
                    continue
                seen.add(asset_id)
                found.append(item)
                added += 1
            if added == 0:
                break
            if cursor:
                body.pop("page", None)
                body["cursor"] = cursor
            elif next_page:
                body.pop("cursor", None)
                body["page"] = next_page
            else:
                break
        return found

    def download_original(self, asset_id: str) -> bytes:
        response = self.request(
            "GET",
            f"/assets/{asset_id}/original",
            timeout=300,
            headers={"Accept": "application/octet-stream"},
        )
        return response.content

    def queue_snapshot(self) -> list[dict]:
        try:
            data = self.json("GET", "/queues")
        except ImmichError as exc:
            if "HTTP 404" not in str(exc):
                raise
            data = None
        if isinstance(data, list):
            return data
        legacy = self.json("GET", "/jobs") or {}
        rows = []
        if isinstance(legacy, dict):
            for name, payload in legacy.items():
                if isinstance(payload, dict) and "jobCounts" in payload:
                    rows.append(
                        {
                            "name": name,
                            "isPaused": bool((payload.get("queueStatus") or {}).get("isPaused")),
                            "statistics": payload.get("jobCounts") or {},
                        }
                    )
        return rows

    def resume_queue(self, name: str) -> None:
        try:
            self.json("PUT", f"/queues/{name}", json={"isPaused": False})
            return
        except ImmichError as exc:
            if "HTTP 404" not in str(exc):
                raise
        self.json(
            "PUT",
            f"/jobs/{name}",
            json={"command": "resume", "force": False},
        )


def _search_items(data) -> tuple[list[dict], str | None, str | int | None]:
    if isinstance(data, list):
        return data, None, None
    if not isinstance(data, dict):
        return [], None, None
    assets = data.get("assets", data)
    if isinstance(assets, list):
        return assets, None, None
    if isinstance(assets, dict):
        items = assets.get("items") or []
        return items, assets.get("nextCursor"), assets.get("nextPage")
    return [], None, None


def _pending(stats: dict) -> int:
    total = 0
    for key in ("active", "waiting", "delayed", "paused"):
        try:
            total += int(stats.get(key) or 0)
        except (TypeError, ValueError):
            continue
    return total


def _stat(stats: dict, key: str) -> int:
    try:
        return int(stats.get(key) or 0)
    except (TypeError, ValueError):
        return 0


def wait_for_face_jobs(immich: Immich) -> None:
    timeout = int(os.environ.get("JOB_TIMEOUT_SECONDS", "21600"))
    deadline = time.monotonic() + timeout
    idle_streak = 0
    seen_work = False
    announced_resume: set[str] = set()
    print("Waiting for thumbnail, metadata, face detection, and facial recognition jobs.")
    print("The first run also downloads ML models, so this can take a while.")

    while True:
        try:
            rows = immich.queue_snapshot()
        except ImmichError as exc:
            if "HTTP 401" in str(exc) or "HTTP 403" in str(exc):
                print(
                    "This API key cannot read Immich job queues. "
                    "Open Administration → Jobs and wait until Face Detection "
                    "and Facial Recognition are idle."
                )
                input("Press Enter to continue naming people... ")
                return
            log.warning("Queue check failed (%s). Retrying.", exc)
            if time.monotonic() > deadline:
                raise SystemExit(f"Gave up waiting for Immich jobs after {timeout}s.") from exc
            time.sleep(POLL_SECONDS)
            continue

        by_name = {row.get("name"): row for row in rows}
        if not by_name:
            raise SystemExit("Immich returned no job queues. Check the server logs.")
        if not seen_work and idle_streak == 0 and not any(name in by_name for name in WATCHED_QUEUES):
            names = ", ".join(sorted(str(name) for name in by_name))
            log.warning("None of the face queues were listed. Queues returned: %s", names)

        pending = 0
        failed = 0
        parts: list[str] = []
        for name in WATCHED_QUEUES:
            row = by_name.get(name)
            if not row:
                continue
            stats = row.get("statistics") or {}
            count = _pending(stats)
            pending += count
            failed += _stat(stats, "failed")
            if row.get("isPaused") and count > 0:
                try:
                    immich.resume_queue(name)
                    if name not in announced_resume:
                        print(f"Resumed paused queue {name}.")
                        announced_resume.add(name)
                except ImmichError as exc:
                    log.warning("Could not resume %s: %s", name, exc)
            if count:
                parts.append(f"{name}={count}")

        if pending > 0:
            seen_work = True
            idle_streak = 0
            detail = ", ".join(parts) if parts else "pending"
            print(f"  jobs still running ({detail}), failed so far: {failed}")
        else:
            idle_streak += 1
            need = IDLE_POLLS_AFTER_WORK if seen_work else IDLE_POLLS_IF_ALREADY_DONE
            print(f"  pipelines idle ({idle_streak}/{need}), failed jobs: {failed}")
            if idle_streak >= need:
                if failed:
                    log.warning(
                        "%s face-pipeline job(s) failed. Naming will use whatever Immich clustered. "
                        "Re-run the failed jobs in Administration → Jobs if clusters look incomplete.",
                        failed,
                    )
                if not seen_work:
                    print(
                        "Face jobs were already idle. If an import is still in progress, "
                        "wait for it to finish and run this script again."
                    )
                return

        if time.monotonic() > deadline:
            raise SystemExit(
                f"Face jobs were still running after {timeout}s. "
                "Raise JOB_TIMEOUT_SECONDS or re-run once the Immich job page is idle."
            )
        time.sleep(POLL_SECONDS)


def import_photos(photos_dir: Path, base_url: str, api_key: str) -> None:
    if not photos_dir.is_dir():
        raise SystemExit(f"Photo folder not found: {photos_dir}")
    executable = _which("immich-go")
    if not executable:
        raise SystemExit(
            "immich-go is not on PATH. Install a release from "
            "https://github.com/simulot/immich-go/releases and re-run."
        )
    command = [
        executable,
        "upload",
        "from-folder",
        f"--server={base_url}",
        f"--api-key={api_key}",
        "--no-ui",
        "--include-extensions=.jpg,.jpeg,.png,.JPG,.JPEG,.PNG",
        str(photos_dir),
    ]
    print(f"Importing {photos_dir} with immich-go.")
    completed = subprocess.run(command, check=False)
    if completed.returncode != 0:
        raise SystemExit(f"immich-go exited {completed.returncode}.")


def _which(name: str) -> str | None:
    from shutil import which

    return which(name)


def reveal_crop(path: Path) -> None:
    if os.environ.get("OPEN_FACE_CROP", "1") == "0":
        return
    if sys.platform == "darwin":
        opener = ["open", str(path)]
    elif sys.platform.startswith("linux"):
        opener = ["xdg-open", str(path)]
    else:
        return
    subprocess.run(opener, check=False, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def prompt_for_names(immich: Immich, clusters: list[dict], base_url: str) -> list[dict]:
    named = [cluster for cluster in clusters if (cluster.get("name") or "").strip()]
    unnamed = [cluster for cluster in clusters if not (cluster.get("name") or "").strip()]

    if named:
        print("\nAlready named (kept on re-run):")
        for cluster in named:
            crop = f"{base_url}/api/people/{cluster['id']}/thumbnail"
            print(
                f"  {cluster['name']}: {cluster['photo_count']} photos"
                f"  crop: {crop}"
            )

    if not unnamed:
        print("\nNo unnamed clusters.")
        return named

    print(
        "\nUnnamed clusters. Type a name, or skip."
        "\nSkip leaves the cluster unnamed and out of Drive."
        "\nFace crops are saved under face-crops/ (the thumbnail URL needs the API key)."
    )
    accepted: list[dict] = []
    for index, cluster in enumerate(unnamed, start=1):
        person_id = cluster["id"]
        crop_url = f"{base_url}/api/people/{person_id}/thumbnail"
        crop_path = immich.save_face_crop(person_id)
        print(
            f"\n[{index}/{len(unnamed)}] photos: {cluster['photo_count']}"
            f"\n  id: {person_id}"
            f"\n  sample face: {crop_url}"
        )
        if crop_path:
            print(f"  saved crop: {crop_path}")
            reveal_crop(crop_path)
        else:
            print("  saved crop: unavailable")

        name = _ask_name()
        if name is None:
            print("  skipped")
            continue
        try:
            immich.rename(person_id, name)
        except ImmichError as exc:
            log.error("Could not name %s as %r: %s", person_id, name, exc)
            continue
        cluster["name"] = name
        accepted.append(cluster)
        print(f"  named {name}")

    return named + accepted


def _ask_name() -> str | None:
    while True:
        try:
            raw = input("Name for this person (or skip): ").strip()
        except EOFError:
            print()
            return None
        if raw.lower() == "skip":
            return None
        if not raw:
            print("Enter a name, or skip.")
            continue
        if "/" in raw or any(ord(ch) < 32 for ch in raw) or len(raw) > 200:
            print("Use a folder name without slashes or control characters (max 200).")
            continue
        return raw


def drive_escape(value: str) -> str:
    return value.replace("\\", "\\\\").replace("'", "\\'")


def safe_filename(asset: dict) -> str:
    original = str(asset.get("originalFileName") or "").replace("\x00", "")
    base = Path(original).name.strip()
    if not base or base in {".", ".."}:
        asset_id = asset.get("id") or "asset"
        base = f"{asset_id}.jpg"
    return base


def connect_drive(libs: dict):
    if not CREDENTIALS_PATH.is_file() and not TOKEN_PATH.is_file():
        raise SystemExit(
            f"Missing {CREDENTIALS_PATH.name}. Create an OAuth desktop client in Google Cloud, "
            "download the JSON, and save it as credentials.json next to organize.py. "
            "See README.md."
        )
    creds = None
    if TOKEN_PATH.is_file():
        creds = libs["Credentials"].from_authorized_user_file(str(TOKEN_PATH), DRIVE_SCOPES)
    if not creds or not creds.valid:
        if creds and creds.expired and creds.refresh_token:
            creds.refresh(libs["Request"]())
        else:
            flow = libs["InstalledAppFlow"].from_client_secrets_file(
                str(CREDENTIALS_PATH), DRIVE_SCOPES
            )
            creds = flow.run_local_server(port=0)
        TOKEN_PATH.write_text(creds.to_json(), encoding="utf-8")
    return libs["build"]("drive", "v3", credentials=creds)


def ensure_parent(drive, http_error, parent_id: str) -> None:
    try:
        found = (
            drive.files()
            .get(fileId=parent_id, fields="id, name, mimeType", supportsAllDrives=True)
            .execute()
        )
    except http_error as exc:
        raise SystemExit(
            f"Cannot open DRIVE_PARENT_ID {parent_id}. "
            "Use the folder id from the Drive URL, and grant this OAuth client access to Drive."
        ) from exc
    if found.get("mimeType") != "application/vnd.google-apps.folder":
        raise SystemExit(f"DRIVE_PARENT_ID {parent_id} is not a folder.")
    print(f"Drive parent folder: {found.get('name')} ({parent_id})")


def find_or_create_folder(drive, http_error, parent_id: str, name: str) -> str:
    query = (
        "mimeType = 'application/vnd.google-apps.folder' "
        f"and name = '{drive_escape(name)}' "
        f"and '{drive_escape(parent_id)}' in parents "
        "and trashed = false"
    )
    found = (
        drive.files()
        .list(
            q=query,
            fields="files(id, name)",
            pageSize=10,
            supportsAllDrives=True,
            includeItemsFromAllDrives=True,
        )
        .execute()
    )
    files = found.get("files") or []
    if files:
        return files[0]["id"]
    try:
        created = (
            drive.files()
            .create(
                body={
                    "name": name,
                    "mimeType": "application/vnd.google-apps.folder",
                    "parents": [parent_id],
                },
                fields="id",
                supportsAllDrives=True,
            )
            .execute()
        )
    except http_error as exc:
        raise ImmichError(f"Could not create Drive folder {name!r}: {exc}") from exc
    return created["id"]


def existing_names(drive, folder_id: str) -> set[str]:
    names: set[str] = set()
    page_token = None
    while True:
        response = (
            drive.files()
            .list(
                q=f"'{drive_escape(folder_id)}' in parents and trashed = false",
                fields="nextPageToken, files(id, name)",
                pageSize=1000,
                pageToken=page_token,
                supportsAllDrives=True,
                includeItemsFromAllDrives=True,
            )
            .execute()
        )
        for item in response.get("files") or []:
            if item.get("name"):
                names.add(item["name"])
        page_token = response.get("nextPageToken")
        if not page_token:
            break
    return names


def upload_person(
    immich: Immich,
    drive,
    libs: dict,
    folder_id: str,
    person_name: str,
    assets: list[dict],
) -> tuple[int, int, int]:
    http_error = libs["HttpError"]
    media_cls = libs["MediaIoBaseUpload"]
    present = existing_names(drive, folder_id)
    uploaded = 0
    skipped = 0
    failed = 0

    for asset in assets:
        filename = safe_filename(asset)
        asset_id = asset.get("id") or "?"
        if filename in present:
            skipped += 1
            continue
        try:
            payload = immich.download_original(asset_id)
            if not payload:
                raise ImmichError(f"empty download for {asset_id}")
            buffer = io.BytesIO(payload)
            media = media_cls(
                buffer,
                mimetype=asset.get("originalMimeType") or "application/octet-stream",
                resumable=True,
                chunksize=1024 * 1024,
            )
            drive.files().create(
                body={"name": filename, "parents": [folder_id]},
                media_body=media,
                fields="id",
                supportsAllDrives=True,
            ).execute()
        except (ImmichError, http_error, OSError) as exc:
            failed += 1
            log.error("Failed %s (%s) for %s: %s", filename, asset_id, person_name, exc)
        else:
            uploaded += 1
            present.add(filename)
            print(f"  uploaded {filename}")
        time.sleep(UPLOAD_PAUSE_SECONDS)

    return uploaded, skipped, failed


def export_people(immich: Immich, drive, libs: dict, parent_id: str, people: list[dict]) -> None:
    http_error = libs["HttpError"]
    if not people:
        print("\nNo named people. Nothing uploaded.")
        print("Photos Immich did not place in a named cluster were left out of Drive.")
        return

    print("\nUploading named people to Drive.")
    for person in people:
        name = (person.get("name") or "").strip()
        if not name:
            continue
        person_id = person["id"]
        try:
            assets = immich.assets_for_person(person_id)
        except ImmichError as exc:
            log.error("Could not list photos for %s: %s", name, exc)
            print(f"{name}: 0 photos uploaded")
            continue
        if not assets:
            print(f"{name}: 0 photos uploaded")
            log.info("%s has no photos. Nothing to upload.", name)
            continue
        try:
            folder_id = find_or_create_folder(drive, http_error, parent_id, name)
            uploaded, skipped, failed = upload_person(
                immich, drive, libs, folder_id, name, assets
            )
        except (ImmichError, http_error, OSError) as exc:
            log.error("Drive export failed for %s: %s", name, exc)
            print(f"{name}: 0 photos uploaded")
            continue
        print(f"{name}: {uploaded} photos uploaded")
        if skipped:
            print(f"  {skipped} already in Drive, left unchanged")
        if failed:
            print(f"  {failed} failed")

    print("Photos Immich did not place in a named cluster were left out of Drive.")


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    args = parse_args()
    if sys.version_info < (3, 10):
        raise SystemExit("Python 3.10 or newer is required.")
    if not sys.stdin.isatty() and not args.export_only:
        raise SystemExit("Naming needs an interactive terminal. Re-run without a pipe, or pass --export-only.")

    load_env(ROOT / ".env")
    libs = load_libraries()
    base_url = os.environ.get("IMMICH_URL", "http://localhost:2283").strip() or "http://localhost:2283"
    api_key = require("IMMICH_API_KEY")
    parent_id = require("DRIVE_PARENT_ID")
    photos_dir = Path(os.environ.get("PHOTOS_DIR", "./photos")).expanduser()
    if not photos_dir.is_absolute():
        photos_dir = (Path.cwd() / photos_dir).resolve()

    immich = Immich(libs["requests"], base_url, api_key)
    immich.ping()
    try:
        immich.json("GET", "/people", params={"page": 1, "size": 1})
    except ImmichError as exc:
        raise SystemExit(f"Immich rejected IMMICH_API_KEY: {exc}") from exc

    drive = connect_drive(libs)
    ensure_parent(drive, libs["HttpError"], parent_id)

    if args.do_import:
        import_photos(photos_dir, base_url, api_key)
    if not args.skip_wait:
        wait_for_face_jobs(immich)

    try:
        people = immich.list_people()
    except ImmichError as exc:
        raise SystemExit(f"Could not list face clusters: {exc}") from exc

    clusters = []
    for person in people:
        person_id = person.get("id")
        if not person_id:
            continue
        try:
            count = immich.photo_count(person_id)
        except ImmichError as exc:
            log.warning("Could not read photo count for %s: %s", person_id, exc)
            count = 0
        person["photo_count"] = count
        clusters.append(person)
    clusters.sort(key=lambda item: (-item["photo_count"], item["id"]))

    if not clusters:
        raise SystemExit(
            "Immich has no face clusters yet. Confirm the import finished and "
            "Face Detection / Facial Recognition completed in Administration → Jobs."
        )

    print(f"\n{len(clusters)} face cluster(s).")
    for index, cluster in enumerate(clusters, start=1):
        label = (cluster.get("name") or "").strip() or "unnamed"
        crop = f"{base_url}/api/people/{cluster['id']}/thumbnail"
        print(f"  {index}. {label}: {cluster['photo_count']} photos  crop: {crop}")

    if args.export_only:
        chosen = [cluster for cluster in clusters if (cluster.get("name") or "").strip()]
    else:
        chosen = prompt_for_names(immich, clusters, base_url)

    export_people(immich, drive, libs, parent_id, chosen)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        print("\nStopped.")
        raise SystemExit(130) from None

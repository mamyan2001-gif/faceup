#!/usr/bin/env python3
"""One-button organizer.

people/<Name>/  pictures of someone you already know
inbox/          new pictures

python3 everyday.py
Then open the page and click Organize.
"""

from __future__ import annotations

import json
import math
import mimetypes
import shutil
import subprocess
import threading
import uuid
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
INBOX = ROOT / "inbox"
PEOPLE = ROOT / "people"
LIBRARY_PATH = PEOPLE / "library.json"
CROPS = PEOPLE / ".crops"
ML_URL = "http://127.0.0.1:3003/predict"
HOST = "127.0.0.1"
PORT = 8734
MAX_DISTANCE = 0.5
SKIP = "_skip"
IMAGE_SUFFIXES = {".jpg", ".jpeg", ".png"}
ENTRIES = json.dumps(
    {
        "facial-recognition": {
            "detection": {"modelName": "buffalo_l", "options": {"minScore": 0.7}},
            "recognition": {"modelName": "buffalo_l"},
        }
    }
)

LOCK = threading.Lock()
PENDING = {}


def load_library():
    if not LIBRARY_PATH.exists():
        return {"people": {}, "files": {}}
    data = json.loads(LIBRARY_PATH.read_text())
    data.setdefault("people", {})
    data.setdefault("files", {})
    return data


def save_library(library):
    PEOPLE.mkdir(parents=True, exist_ok=True)
    temporary = LIBRARY_PATH.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(library))
    temporary.replace(LIBRARY_PATH)


def normalize(vector):
    total = math.sqrt(sum(value * value for value in vector))
    if total == 0:
        return None
    return [value / total for value in vector]


def distance(left, right):
    return 1.0 - sum(a * b for a, b in zip(left, right))


def images_in(folder, nested):
    if not folder.exists():
        return []
    found = []
    walker = folder.rglob("*") if nested else folder.glob("*")
    for path in walker:
        if path.is_file() and path.suffix.lower() in IMAGE_SUFFIXES and not path.name.startswith("."):
            found.append(path)
    return sorted(found)


def safe_name(name):
    cleaned = " ".join(name.replace("/", " ").replace("\\", " ").split())
    if cleaned in {".", ".."} or cleaned.startswith("."):
        return ""
    return cleaned


def post_image(path):
    boundary = "----everyday" + uuid.uuid4().hex
    image = path.read_bytes()
    suffix = path.suffix.lower()
    content_type = "image/png" if suffix == ".png" else "image/jpeg"
    body = b"".join(
        [
            ("--" + boundary + "\r\n").encode(),
            b'Content-Disposition: form-data; name="entries"\r\n\r\n',
            ENTRIES.encode(),
            b"\r\n",
            ("--" + boundary + "\r\n").encode(),
            (
                'Content-Disposition: form-data; name="image"; filename="%s"\r\n'
                "Content-Type: %s\r\n\r\n" % (path.name, content_type)
            ).encode(),
            image,
            b"\r\n",
            ("--" + boundary + "--\r\n").encode(),
        ]
    )
    request = Request(
        ML_URL,
        data=body,
        headers={"Content-Type": "multipart/form-data; boundary=" + boundary},
        method="POST",
    )
    try:
        with urlopen(request, timeout=180) as response:
            return json.loads(response.read().decode())
    except HTTPError as exc:
        detail = exc.read().decode(errors="replace")[:300]
        raise RuntimeError("%s: HTTP %s %s" % (path.name, exc.code, detail))
    except URLError as exc:
        raise RuntimeError("Face engine is not running. Start it with: docker compose up -d") from exc


def read_faces(path):
    payload = post_image(path)
    faces = payload.get("facial-recognition") or []
    if isinstance(faces, dict):
        faces = faces.get("faces") or faces.get("items") or []
    parsed = []
    for face in faces:
        raw = face.get("embedding")
        if isinstance(raw, str):
            raw = json.loads(raw)
        vector = normalize([float(value) for value in raw])
        if vector is None:
            continue
        box = face.get("boundingBox") or face.get("box") or {}
        if isinstance(box, (list, tuple)) and len(box) >= 4:
            x1, y1, x2, y2 = [float(value) for value in box[:4]]
        else:
            x1 = float(box.get("x1", box.get("left", 0)))
            y1 = float(box.get("y1", box.get("top", 0)))
            x2 = float(box.get("x2", x1 + float(box.get("width", 0))))
            y2 = float(box.get("y2", y1 + float(box.get("height", 0))))
        parsed.append(
            {
                "vector": vector,
                "box": (x1, y1, x2, y2),
                "area": max(0.0, (x2 - x1) * (y2 - y1)),
                "score": float(face.get("score") or 0),
            }
        )
    parsed.sort(key=lambda item: item["area"], reverse=True)
    return parsed


def nearest_person(vector, library, include_skip):
    best_name = None
    best_distance = 99.0
    for name, vectors in library["people"].items():
        if name == SKIP and not include_skip:
            continue
        if name == SKIP and include_skip is False:
            continue
        for known in vectors:
            gap = distance(vector, known)
            if gap < best_distance:
                best_distance = gap
                best_name = name
    if best_name is None or best_distance > MAX_DISTANCE:
        return None, best_distance
    return best_name, best_distance


def remember(library, name, vectors):
    bucket = library["people"].setdefault(name, [])
    for vector in vectors:
        if any(distance(vector, existing) < 0.05 for existing in bucket):
            continue
        bucket.append(vector)
    if len(bucket) > 40:
        del bucket[:-40]


def file_hash(path):
    import hashlib

    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def copy_into(person, source):
    folder = PEOPLE / person
    folder.mkdir(parents=True, exist_ok=True)
    destination = folder / source.name
    number = 2
    while destination.exists() and destination.stat().st_size != source.stat().st_size:
        destination = folder / ("%s-%s%s" % (source.stem, number, source.suffix))
        number += 1
    created = not destination.exists()
    if created:
        shutil.copy2(source, destination)
    return created


def crop_face(source, box, destination):
    x1, y1, x2, y2 = box
    width = max(1, int(x2 - x1))
    height = max(1, int(y2 - y1))
    pad_x = int(width * 0.35)
    pad_y = int(height * 0.35)
    left = max(0, int(x1) - pad_x)
    top = max(0, int(y1) - pad_y)
    crop_w = width + pad_x * 2
    crop_h = height + pad_y * 2
    destination.parent.mkdir(parents=True, exist_ok=True)
    command = [
        "sips",
        "-c",
        str(crop_h),
        str(crop_w),
        "--cropOffset",
        str(top),
        str(left),
        str(source),
        "--out",
        str(destination),
    ]
    try:
        subprocess.run(command, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if destination.exists() and destination.stat().st_size > 500:
            return
    except (subprocess.CalledProcessError, OSError):
        pass
    shutil.copy2(source, destination)


def learn_existing(library):
    learned = 0
    if not PEOPLE.exists():
        return learned
    for folder in sorted(PEOPLE.iterdir()):
        if not folder.is_dir() or folder.name.startswith(".") or folder.name.startswith("_"):
            continue
        name = safe_name(folder.name)
        if not name:
            continue
        for path in images_in(folder, nested=False):
            digest = file_hash(path)
            if digest in library["files"]:
                continue
            faces = read_faces(path)
            if not faces:
                library["files"][digest] = []
                continue
            remember(library, name, [faces[0]["vector"]])
            library["files"][digest] = [name]
            learned += 1
    return learned


def cluster_faces(faces):
    parent = list(range(len(faces)))

    def find(index):
        while parent[index] != index:
            parent[index] = parent[parent[index]]
            index = parent[index]
        return index

    for left in range(len(faces)):
        for right in range(left + 1, len(faces)):
            if distance(faces[left]["vector"], faces[right]["vector"]) <= MAX_DISTANCE:
                parent[find(right)] = find(left)
    groups = {}
    for index, face in enumerate(faces):
        groups.setdefault(find(index), []).append(face)
    return list(groups.values())


def apply_pending(library, names, skip_ids):
    for cluster_id, cluster in list(PENDING.items()):
        chosen = safe_name(names.get(cluster_id, ""))
        skipped = cluster_id in skip_ids
        if not chosen and not skipped:
            continue
        remember(library, SKIP if skipped else chosen, [face["vector"] for face in cluster["faces"]])
        del PENDING[cluster_id]


def organize(library, names, skip_ids):
    apply_pending(library, names, skip_ids)
    learned = learn_existing(library)
    filed = {}
    unknowns = []
    no_face = 0
    inbox_files = images_in(INBOX, nested=False)
    detections = []
    for path in inbox_files:
        faces = read_faces(path)
        detections.append((path, faces))

    unmatched = []
    ready_to_remove = []
    for path, faces in detections:
        if not faces:
            no_face += 1
            destination = INBOX / "no-face"
            destination.mkdir(parents=True, exist_ok=True)
            target = destination / path.name
            if target.exists():
                target = destination / ("%s-%s%s" % (path.stem, uuid.uuid4().hex[:4], path.suffix))
            shutil.move(str(path), str(target))
            continue
        decisions = []
        open_faces = []
        for face in faces:
            person, _gap = nearest_person(face["vector"], library, include_skip=False)
            if person:
                decisions.append(person)
                continue
            skipped, _gap = nearest_person(face["vector"], library, include_skip=True)
            if skipped == SKIP:
                decisions.append(SKIP)
                continue
            open_faces.append(face)
        real_people = sorted(set(item for item in decisions if item != SKIP))
        for person in real_people:
            if copy_into(person, path):
                filed[person] = filed.get(person, 0) + 1
        if open_faces:
            for face in open_faces:
                face["file"] = path
                unmatched.append(face)
        elif real_people:
            ready_to_remove.append((path, "filed"))
            library["files"][file_hash(path)] = real_people
        else:
            ready_to_remove.append((path, "skipped"))

    skipped_count = 0
    for path, kind in ready_to_remove:
        if not path.exists():
            continue
        if kind == "skipped":
            destination = INBOX / "skipped"
            destination.mkdir(parents=True, exist_ok=True)
            target = destination / path.name
            if target.exists():
                target = destination / ("%s-%s%s" % (path.stem, uuid.uuid4().hex[:4], path.suffix))
            shutil.move(str(path), str(target))
            skipped_count += 1
        else:
            path.unlink()

    PENDING.clear()
    if CROPS.exists():
        shutil.rmtree(CROPS)
    CROPS.mkdir(parents=True, exist_ok=True)
    for group in cluster_faces(unmatched):
        cluster_id = uuid.uuid4().hex[:8]
        sample = max(group, key=lambda face: face["area"])
        crop_path = CROPS / (cluster_id + ".jpg")
        crop_face(sample["file"], sample["box"], crop_path)
        files = []
        seen = set()
        for face in group:
            if face["file"] not in seen:
                seen.add(face["file"])
                files.append(face["file"])
        PENDING[cluster_id] = {"faces": group, "files": files}
        unknowns.append(
            {
                "id": cluster_id,
                "photos": len(files),
                "crop": "/crop/" + cluster_id + ".jpg",
            }
        )

    save_library(library)
    summary = [{"person": person, "photos": count} for person, count in sorted(filed.items())]
    return {
        "learned": learned,
        "filed": summary,
        "unknown": unknowns,
        "no_face": no_face,
        "skipped": skipped_count,
        "inbox_left": len(images_in(INBOX, nested=False)),
    }


PAGE = """<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Organize photos</title>
<style>
  body { margin: 0; background: #f3f1eb; color: #1c1c1c; font: 17px/1.45 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  main { max-width: 760px; margin: 0 auto; padding: 48px 20px 80px; }
  h1 { font-size: 32px; line-height: 1.15; margin: 0 0 12px; }
  .lead { margin: 0 0 28px; max-width: 38em; }
  .folders { display: flex; gap: 24px; margin: 0 0 24px; color: #444; }
  button { appearance: none; background: #1c1c1c; color: white; border: 0; font: 600 18px/1 -apple-system, BlinkMacSystemFont, sans-serif; padding: 16px 28px; cursor: pointer; }
  button:disabled { opacity: 0.45; cursor: wait; }
  .status { min-height: 1.4em; margin: 18px 0 0; }
  .warn { color: #8a3b12; }
  .cards { display: grid; gap: 12px; margin-top: 28px; }
  article { display: grid; grid-template-columns: 168px 1fr; gap: 16px; background: white; padding: 12px; align-items: center; }
  img { width: 168px; height: 168px; object-fit: cover; background: #ddd; }
  label { display: block; font-size: 14px; color: #555; margin-bottom: 8px; }
  input[type=text] { width: 100%; box-sizing: border-box; font: inherit; padding: 10px 12px; border: 1px solid #c8c4ba; }
  .skip { margin-top: 10px; font-size: 14px; color: #333; }
  h2 { font-size: 20px; margin: 32px 0 8px; }
</style>
</head>
<body>
<main>
  <h1>Organize photos</h1>
  <p class="lead">Drop new pictures into the inbox folder. Pictures of people you already know can live in a folder under people, using their name. One click files the inbox.</p>
  <div class="folders">
    <div>Inbox <strong id="inbox-count">…</strong></div>
    <div>People <strong id="people-count">…</strong></div>
  </div>
  <button id="go" type="button">Organize</button>
  <p class="status" id="status"></p>
  <div id="results"></div>
</main>
<script>
const statusEl = document.getElementById("status");
const results = document.getElementById("results");
const button = document.getElementById("go");

function namesFromPage() {
  const names = {};
  const skip = [];
  document.querySelectorAll("[data-cluster]").forEach((card) => {
    const id = card.dataset.cluster;
    if (card.querySelector("input[type=checkbox]").checked) skip.push(id);
    else names[id] = card.querySelector("input[type=text]").value.trim();
  });
  return { names, skip };
}

function draw(data) {
  document.getElementById("inbox-count").textContent = data.inbox + (data.inbox === 1 ? " photo" : " photos");
  document.getElementById("people-count").textContent = data.people.length ? data.people.join(", ") : "none yet";
  if (!data.engine) {
    statusEl.className = "status warn";
    statusEl.textContent = "The face engine is not running. In this project folder, run: docker compose up -d";
    button.disabled = true;
    return;
  }
  button.disabled = false;
}

async function refresh() {
  const data = await fetch("/api/status").then((response) => response.json());
  draw(data);
}

function showOutcome(data) {
  const parts = [];
  if (data.learned) parts.push("Learned " + data.learned + (data.learned === 1 ? " photo" : " photos") + " already in people folders.");
  if (data.filed && data.filed.length) {
    parts.push(data.filed.map((item) => "Filed " + item.photos + (item.photos === 1 ? " photo into " : " photos into ") + item.person).join(". "));
  }
  if (data.no_face) parts.push(data.no_face + (data.no_face === 1 ? " photo had no face" : " photos had no face") + " and moved to inbox/no-face.");
  if (data.skipped) parts.push(data.skipped + " set aside in inbox/skipped.");
  if (!data.unknown.length && !parts.length) parts.push(data.inbox_left ? "Nothing new to file." : "Inbox is clear.");
  statusEl.className = "status";
  statusEl.textContent = parts.join(" ");

  if (!data.unknown.length) {
    results.innerHTML = "";
    return;
  }
  const cards = data.unknown.map((item) => `
    <article data-cluster="${item.id}">
      <img src="${item.crop}" alt="">
      <div>
        <label>${item.photos} photo${item.photos === 1 ? "" : "s"} of someone new</label>
        <input type="text" placeholder="Type their name" autocomplete="name">
        <label class="skip"><input type="checkbox"> Not a person</label>
      </div>
    </article>`).join("");
  results.innerHTML = `<h2>Who is this?</h2><p>Type a name, then click Organize again.</p><div class="cards">${cards}</div>`;
}

button.addEventListener("click", async () => {
  button.disabled = true;
  const previous = button.textContent;
  button.textContent = "Organizing…";
  statusEl.className = "status";
  statusEl.textContent = "Looking at faces. The first photos take a moment.";
  try {
    const response = await fetch("/api/organize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(namesFromPage()),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Organize failed");
    showOutcome(data);
    await refresh();
  } catch (error) {
    statusEl.className = "status warn";
    statusEl.textContent = error.message;
  } finally {
    button.textContent = previous;
    if (!statusEl.classList.contains("warn") || statusEl.textContent.indexOf("face engine") === -1) button.disabled = false;
  }
});

refresh();
</script>
</body>
</html>
"""


class Handler(BaseHTTPRequestHandler):
    def log_message(self, fmt, *args):
        return

    def send_json(self, payload, status=200):
        body = json.dumps(payload).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        if self.path == "/":
            body = PAGE.encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        if self.path == "/api/status":
            library = load_library()
            engine = True
            try:
                urlopen(Request(ML_URL.replace("/predict", "/ping"), method="GET"), timeout=2).read()
            except Exception:
                try:
                    urlopen(Request("http://127.0.0.1:3003/", method="GET"), timeout=2).read()
                except Exception:
                    engine = probe_engine()
            people = sorted(name for name in library["people"] if name != SKIP)
            self.send_json(
                {
                    "inbox": len(images_in(INBOX, nested=False)),
                    "people": people,
                    "engine": engine,
                }
            )
            return
        if self.path.startswith("/crop/"):
            name = Path(self.path).name
            path = CROPS / name
            if not path.is_file():
                self.send_error(404)
                return
            body = path.read_bytes()
            mime = mimetypes.guess_type(path.name)[0] or "image/jpeg"
            self.send_response(200)
            self.send_header("Content-Type", mime)
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        self.send_error(404)

    def do_POST(self):
        if self.path != "/api/organize":
            self.send_error(404)
            return
        length = int(self.headers.get("Content-Length", "0"))
        raw = self.rfile.read(length) if length else b"{}"
        try:
            payload = json.loads(raw.decode() or "{}")
        except json.JSONDecodeError:
            self.send_json({"error": "The page sent an unreadable request."}, 400)
            return
        if not LOCK.acquire(blocking=False):
            self.send_json({"error": "Organize is already running."}, 409)
            return
        try:
            library = load_library()
            names = payload.get("names") or {}
            skip_ids = set(payload.get("skip") or [])
            result = organize(library, names, skip_ids)
            self.send_json(result)
        except RuntimeError as exc:
            self.send_json({"error": str(exc)}, 503)
        except Exception as exc:
            self.send_json({"error": str(exc)}, 500)
        finally:
            LOCK.release()


def probe_engine():
    try:
        request = Request(ML_URL, data=b"", method="POST")
        urlopen(request, timeout=3).read()
        return True
    except HTTPError:
        return True
    except Exception:
        return False


def main():
    INBOX.mkdir(parents=True, exist_ok=True)
    PEOPLE.mkdir(parents=True, exist_ok=True)
    server = ThreadingHTTPServer((HOST, PORT), Handler)
    url = "http://%s:%s/" % (HOST, PORT)
    print("Organize photos at " + url)
    print("Inbox:  " + str(INBOX))
    print("People: " + str(PEOPLE))
    threading.Timer(0.4, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print()


if __name__ == "__main__":
    main()

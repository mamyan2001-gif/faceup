#!/usr/bin/env python3
"""Score plenary-session photos against official deputy portraits."""

import json
import struct
import uuid
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import numpy as np

OFFICIAL = Path("/tmp/parliament")
PHOTOS = Path("/tmp/session-photos")
ML_URL = "http://127.0.0.1:3003/predict"
MAX_DISTANCE = 0.5
ENTRIES = json.dumps(
    {
        "facial-recognition": {
            "detection": {"modelName": "buffalo_l", "options": {"minScore": 0.7}},
            "recognition": {"modelName": "buffalo_l"},
        }
    }
)


def jpeg_size(path: Path) -> tuple[int, int]:
    data = path.read_bytes()
    index = 2
    while index + 9 < len(data):
        if data[index] != 0xFF:
            break
        marker = data[index + 1]
        if marker in (0xC0, 0xC1, 0xC2):
            height, width = struct.unpack(">HH", data[index + 5 : index + 9])
            return int(width), int(height)
        if marker == 0xD9:
            break
        length = struct.unpack(">H", data[index + 2 : index + 4])[0]
        index += 2 + length
    return 0, 0


def post_image(path: Path) -> dict:
    boundary = "----session" + uuid.uuid4().hex
    image = path.read_bytes()
    body = b"".join(
        [
            f"--{boundary}\r\n".encode(),
            b'Content-Disposition: form-data; name="entries"\r\n\r\n',
            ENTRIES.encode(),
            b"\r\n",
            f"--{boundary}\r\n".encode(),
            (
                f'Content-Disposition: form-data; name="image"; filename="{path.name}"\r\n'
                "Content-Type: image/jpeg\r\n\r\n"
            ).encode(),
            image,
            b"\r\n",
            f"--{boundary}--\r\n".encode(),
        ]
    )
    request = Request(
        ML_URL,
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
        method="POST",
    )
    try:
        with urlopen(request, timeout=180) as response:
            return json.loads(response.read().decode())
    except HTTPError as exc:
        detail = exc.read().decode(errors="replace")[:400]
        raise RuntimeError(f"{path.name}: HTTP {exc.code} {detail}") from exc


def faces_of(payload: dict) -> list[dict]:
    faces = payload.get("facial-recognition") or []
    if isinstance(faces, dict):
        faces = faces.get("faces") or faces.get("items") or []
    parsed = []
    for face in faces:
        raw = face.get("embedding")
        if isinstance(raw, str):
            raw = json.loads(raw)
        vector = np.asarray(raw, dtype=np.float32)
        norm = np.linalg.norm(vector)
        if norm == 0:
            continue
        box = face.get("boundingBox") or face.get("box") or {}
        if isinstance(box, (list, tuple)) and len(box) >= 4:
            x1, y1, x2, y2 = [float(v) for v in box[:4]]
        else:
            x1 = float(box.get("x1", box.get("left", 0)))
            y1 = float(box.get("y1", box.get("top", 0)))
            x2 = float(box.get("x2", x1 + float(box.get("width", 0))))
            y2 = float(box.get("y2", y1 + float(box.get("height", 0))))
        parsed.append({"vector": vector / norm, "area": max(0.0, (x2 - x1) * (y2 - y1)), "score": float(face.get("score") or 0)})
    return parsed


def main() -> None:
    official_paths = sorted(OFFICIAL.glob("*.jpg"))
    names = [path.stem.replace("_", " ") for path in official_paths]
    gallery = []
    for index, path in enumerate(official_paths, start=1):
        found = faces_of(post_image(path))
        if not found:
            raise SystemExit(f"official portrait has no face: {path.name}")
        gallery.append(found[0]["vector"])
        if index % 20 == 0 or index == len(official_paths):
            print(f"[official {index}/{len(official_paths)}]", flush=True)
    matrix = np.stack(gallery)
    manifest = json.loads((PHOTOS / "manifest.json").read_text())
    rows = []
    for index, item in enumerate(manifest, start=1):
        path = PHOTOS / item["file"]
        found = faces_of(post_image(path))
        width, height = jpeg_size(path)
        print(f"[session {index}/{len(manifest)}] {item['file']} faces={len(found)}", flush=True)
        if not found:
            rows.append({"file": item["file"], "date": item["date"], "title": item["title"], "members": item["members"], "faces": 0, "main": None})
            continue
        found.sort(key=lambda face: face["area"], reverse=True)
        distance = 1.0 - (np.stack([face["vector"] for face in found]) @ matrix.T)
        main = int(np.argmin(distance[0]))
        main_distance = float(distance[0, main])
        tagged = []
        for member in item["members"]:
            if member not in names:
                continue
            column = names.index(member)
            best = float(distance[:, column].min())
            tagged.append({"member": member, "distance": round(best, 3), "matched": best <= MAX_DISTANCE})
        present = []
        for face_index in range(distance.shape[0]):
            nearest = int(np.argmin(distance[face_index]))
            if float(distance[face_index, nearest]) <= MAX_DISTANCE:
                present.append(names[nearest])
        face_fraction = found[0]["area"] / (width * height) if width and height else None
        rows.append(
            {
                "file": item["file"],
                "date": item["date"],
                "title": item["title"],
                "members": item["members"],
                "faces": len(found),
                "main_face_share": None if face_fraction is None else round(face_fraction, 3),
                "main_person": names[main] if main_distance <= MAX_DISTANCE else None,
                "main_distance": round(main_distance, 3),
                "tagged": tagged,
                "also_present": sorted(set(present) - set(item["members"])),
            }
        )
    matched_tags = sum(tag["matched"] for row in rows for tag in row.get("tagged") or [])
    tag_checks = sum(len(row.get("tagged") or []) for row in rows)
    main_hits = sum(1 for row in rows if row.get("main_person") in (row.get("members") or []))
    main_other = sum(1 for row in rows if row.get("main_person") and row.get("main_person") not in (row.get("members") or []))
    main_none = sum(1 for row in rows if not row.get("main_person"))
    by_story = {}
    for row in rows:
        for tag in row.get("tagged") or []:
            slot = by_story.setdefault((row["date"], tag["member"]), {"photos": 0, "matched": 0, "title": row["title"]})
            slot["photos"] += 1
            slot["matched"] += int(tag["matched"])
    stories = [
        {"date": date, "member": member, **slot}
        for (date, member), slot in sorted(by_story.items())
    ]
    report = {
        "photos": len(rows),
        "tag_checks": tag_checks,
        "tag_matches": matched_tags,
        "largest_face_is_tagged_deputy": main_hits,
        "largest_face_is_other_deputy": main_other,
        "largest_face_unnamed": main_none,
        "stories_found": sum(1 for story in stories if story["matched"]),
        "stories": stories,
        "rows": rows,
    }
    print("RESULT " + json.dumps(report))


if __name__ == "__main__":
    main()

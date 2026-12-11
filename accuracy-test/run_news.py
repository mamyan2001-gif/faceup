#!/usr/bin/env python3
"""Score parliament.am news photos against official member portraits."""

import json
import uuid
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import numpy as np

OFFICIAL = Path("/tmp/parliament")
NEWS = Path("/tmp/news-photos")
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


def post_image(path: Path) -> dict:
    boundary = "----news" + uuid.uuid4().hex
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


def embeddings(payload: dict) -> list[np.ndarray]:
    faces = payload.get("facial-recognition") or []
    if isinstance(faces, dict):
        faces = faces.get("faces") or faces.get("items") or []
    vectors = []
    for face in faces:
        raw = face.get("embedding")
        if isinstance(raw, str):
            raw = json.loads(raw)
        vector = np.asarray(raw, dtype=np.float32)
        norm = np.linalg.norm(vector)
        if norm == 0:
            continue
        vectors.append(vector / norm)
    return vectors


def main() -> None:
    official_paths = sorted(OFFICIAL.glob("*.jpg"))
    names = [path.stem.replace("_", " ") for path in official_paths]
    gallery = []
    for index, path in enumerate(official_paths, start=1):
        found = embeddings(post_image(path))
        if not found:
            raise SystemExit(f"official portrait has no face: {path.name}")
        gallery.append(found[0])
        if index % 20 == 0 or index == len(official_paths):
            print(f"[official {index}/{len(official_paths)}]", flush=True)
    matrix = np.stack(gallery)
    manifest = json.loads((NEWS / "manifest.json").read_text())

    trials = []
    for index, item in enumerate(manifest, start=1):
        path = NEWS / item["file"]
        found = embeddings(post_image(path))
        print(f"[news {index}/{len(manifest)}] {item['file']} faces={len(found)}", flush=True)
        if not found:
            for member in item["members"]:
                trials.append({"file": item["file"], "date": item["date"], "member": member, "faces": 0, "outcome": "no_face"})
            continue
        distance = 1.0 - (np.stack(found) @ matrix.T)
        present = set()
        for face_index in range(distance.shape[0]):
            nearest = int(np.argmin(distance[face_index]))
            if float(distance[face_index, nearest]) <= MAX_DISTANCE:
                present.add(names[nearest])
        for member in item["members"]:
            if member not in names:
                trials.append({"file": item["file"], "date": item["date"], "member": member, "faces": len(found), "outcome": "no_portrait"})
                continue
            column = names.index(member)
            own = distance[:, column]
            best_face = int(np.argmin(own))
            own_distance = float(own[best_face])
            nearest = int(np.argmin(distance[best_face]))
            if own_distance <= MAX_DISTANCE and nearest == column:
                outcome = "matched"
            elif float(distance[best_face, nearest]) <= MAX_DISTANCE and nearest != column:
                outcome = "wrong_person"
            else:
                outcome = "missed"
            trials.append(
                {
                    "file": item["file"],
                    "date": item["date"],
                    "member": member,
                    "faces": len(found),
                    "outcome": outcome,
                    "distance": round(own_distance, 3),
                    "nearest": names[nearest],
                    "nearest_distance": round(float(distance[best_face, nearest]), 3),
                    "others_in_photo": sorted(present - set(item["members"])),
                }
            )

    counts = {}
    for trial in trials:
        counts[trial["outcome"]] = counts.get(trial["outcome"], 0) + 1
    by_member = {}
    for trial in trials:
        slot = by_member.setdefault(trial["member"], {"photos": 0, "matched": 0})
        slot["photos"] += 1
        slot["matched"] += int(trial["outcome"] == "matched")
    report = {
        "photos": len(manifest),
        "tagged_checks": len(trials),
        "outcomes": counts,
        "by_member": by_member,
        "misses": [trial for trial in trials if trial["outcome"] != "matched"],
    }
    print("RESULT " + json.dumps(report))


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Compare web photos of deputies with their official parliament portraits.

Gallery is one official portrait per member. For each web photo, every
detected face is compared with that gallery. A face matches a member when
cosine distance is at or below 0.5, Immich's default.
"""

import json
import uuid
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import numpy as np

OFFICIAL = Path("/tmp/parliament")
WEB = Path("/tmp/web-photos")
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
    boundary = "----web" + uuid.uuid4().hex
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

    photos = sorted(WEB.glob("*/*"))
    rows = []
    for index, path in enumerate(photos, start=1):
        claimed = path.parent.name.replace("_", " ")
        if claimed not in names:
            raise SystemExit(f"no official portrait for {claimed}")
        claimed_index = names.index(claimed)
        found = embeddings(post_image(path))
        print(f"[web {index}/{len(photos)}] {path.parent.name}/{path.name} faces={len(found)}", flush=True)
        if not found:
            rows.append(
                {
                    "person": claimed,
                    "file": path.name,
                    "faces": 0,
                    "outcome": "no_face",
                }
            )
            continue
        face_matrix = np.stack(found)
        distance = 1.0 - (face_matrix @ matrix.T)
        own = distance[:, claimed_index]
        best_face = int(np.argmin(own))
        own_distance = float(own[best_face])
        nearest = int(np.argmin(distance[best_face]))
        nearest_distance = float(distance[best_face, nearest])
        # Other people matched by any face in this photo, ignoring the claimed member.
        others = []
        for face_index in range(distance.shape[0]):
            order = np.argsort(distance[face_index])
            for candidate in order[:3]:
                if int(candidate) == claimed_index:
                    continue
                if distance[face_index, candidate] <= MAX_DISTANCE:
                    others.append(
                        {
                            "person": names[int(candidate)],
                            "distance": float(distance[face_index, candidate]),
                        }
                    )
                    break
        if own_distance <= MAX_DISTANCE and nearest == claimed_index:
            outcome = "same_person"
        elif own_distance <= MAX_DISTANCE:
            outcome = "same_person_and_someone_closer"
        elif nearest_distance <= MAX_DISTANCE:
            outcome = "wrong_person"
        else:
            outcome = "no_match"
        rows.append(
            {
                "person": claimed,
                "file": path.name,
                "faces": len(found),
                "outcome": outcome,
                "distance_to_own_portrait": round(own_distance, 3),
                "nearest_official": names[nearest],
                "nearest_distance": round(nearest_distance, 3),
                "other_members_also_in_photo": others,
            }
        )

    counts = {}
    for row in rows:
        counts[row["outcome"]] = counts.get(row["outcome"], 0) + 1
    report = {
        "web_photos": len(rows),
        "people": len({row["person"] for row in rows}),
        "outcomes": counts,
        "matched_own_portrait": sum(row["outcome"].startswith("same_person") for row in rows),
        "wrong_person": counts.get("wrong_person", 0),
        "rows": rows,
    }
    print("RESULT " + json.dumps(report))


if __name__ == "__main__":
    main()

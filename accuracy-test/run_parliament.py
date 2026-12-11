#!/usr/bin/env python3
"""Score buffalo_l on one official portrait per current National Assembly member.

Each file is a different person, so this measures detection and whether
different members stay far enough apart to avoid a false merge. It cannot
measure same-person recall: the official site publishes one portrait each.
Immich creates a person only when at least 3 faces are within cosine
distance 0.5, so a single portrait per member does not become a cluster
unless three different members are that close.
"""

import json
import uuid
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import numpy as np

SAMPLE = Path("/tmp/parliament")
ML_URL = "http://127.0.0.1:3003/predict"
MAX_DISTANCE = 0.5
MIN_FACES = 3
ENTRIES = json.dumps(
    {
        "facial-recognition": {
            "detection": {"modelName": "buffalo_l", "options": {"minScore": 0.7}},
            "recognition": {"modelName": "buffalo_l"},
        }
    }
)


def post_image(path: Path) -> dict:
    boundary = "----parliament" + uuid.uuid4().hex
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
        detail = exc.read().decode(errors="replace")[:500]
        raise RuntimeError(f"{path.name}: HTTP {exc.code} {detail}") from exc


def faces_of(payload: dict) -> list[tuple[np.ndarray, float]]:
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
        parsed.append((vector / norm, float(face.get("score") or 0)))
    parsed.sort(key=lambda item: item[1], reverse=True)
    return parsed


def summarize(values: np.ndarray) -> dict[str, float]:
    if values.size == 0:
        return {}
    return {
        "min": float(values.min()),
        "p10": float(np.percentile(values, 10)),
        "median": float(np.median(values)),
        "p90": float(np.percentile(values, 90)),
        "max": float(values.max()),
    }


def main() -> None:
    photos = sorted(SAMPLE.glob("*.jpg"))
    labels: list[str] = []
    vectors: list[np.ndarray] = []
    scores: list[float] = []
    missed: list[str] = []
    extra: list[dict[str, int | str]] = []

    for index, path in enumerate(photos, start=1):
        found = faces_of(post_image(path))
        print(f"[{index}/{len(photos)}] {path.name} faces={len(found)}", flush=True)
        if not found:
            missed.append(path.stem)
            continue
        vector, score = found[0]
        labels.append(path.stem.replace("_", " "))
        vectors.append(vector)
        scores.append(score)
        if len(found) > 1:
            extra.append({"person": path.stem.replace("_", " "), "faces": len(found)})

    matrix = np.stack(vectors)
    distance = 1.0 - (matrix @ matrix.T)
    np.fill_diagonal(distance, np.inf)
    nearest = distance.min(axis=1)
    pair_i, pair_j = np.triu_indices(len(vectors), k=1)
    pair_distance = distance[pair_i, pair_j]
    closest = np.argsort(pair_distance)[:15]
    close_pairs = [
        {
            "a": labels[int(pair_i[index])],
            "b": labels[int(pair_j[index])],
            "distance": float(pair_distance[index]),
        }
        for index in closest
    ]
    within = pair_distance <= MAX_DISTANCE
    neighbor_counts = (distance <= MAX_DISTANCE).sum(axis=1)

    report = {
        "photos": len(photos),
        "people_with_a_face": len(vectors),
        "no_face": missed,
        "extra_faces": extra,
        "detection_score": summarize(np.asarray(scores, dtype=np.float32)),
        "nearest_other_member": summarize(nearest),
        "nearest_other_within_0_5": int((nearest <= MAX_DISTANCE).sum()),
        "different_person_pairs": int(pair_distance.size),
        "pairs_within_0_5": int(within.sum()),
        "pairs_within_0_6": int((pair_distance <= 0.6).sum()),
        "closest_pairs": close_pairs,
        "faces_with_2_or_more_neighbors_within_0_5": int((neighbor_counts >= 2).sum()),
        "immich_would_create_person_clusters": bool((neighbor_counts >= 2).any()),
        "note": (
            "One portrait per person. Immich still needs 3 faces within distance "
            "0.5 before it creates a person, so these portraits stay unnamed "
            "unless different members are that close."
        ),
    }
    print("RESULT " + json.dumps(report))


if __name__ == "__main__":
    main()

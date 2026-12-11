#!/usr/bin/env python3
"""Compare Immich face matches across photo conditions. No uploads."""

import json
import os
import uuid
from pathlib import Path
from urllib.request import Request, urlopen

import numpy as np

SAMPLE = Path(os.environ.get("SAMPLE_DIR", "/photos"))
CONDITIONS = Path(os.environ.get("COND_DIR", "/conditions"))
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
    boundary = "----cond" + uuid.uuid4().hex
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
    with urlopen(request, timeout=180) as response:
        return json.loads(response.read().decode())


def embed(path: Path):
    payload = post_image(path)
    faces = payload.get("facial-recognition") or []
    if not isinstance(faces, list) or not faces:
        return None
    best = max(faces, key=lambda face: float(face.get("score") or 0))
    raw = best.get("embedding")
    if isinstance(raw, str):
        raw = json.loads(raw)
    vector = np.asarray(raw, dtype=np.float32)
    norm = np.linalg.norm(vector)
    if norm == 0:
        return None
    return vector / norm, float(best.get("score") or 0), len(faces)


def cluster(vectors: list[np.ndarray]) -> list:
    count = len(vectors)
    matrix = np.stack(vectors)
    distance = 1.0 - (matrix @ matrix.T)
    np.fill_diagonal(distance, 0.0)
    core = [
        index
        for index in range(count)
        if int(np.sum(distance[index] <= MAX_DISTANCE)) >= MIN_FACES
    ]
    parent = {index: index for index in core}

    def find(index: int) -> int:
        while parent[index] != index:
            parent[index] = parent[parent[index]]
            index = parent[index]
        return index

    for pos, left in enumerate(core):
        for right in core[pos + 1 :]:
            if distance[left, right] <= MAX_DISTANCE:
                root_left, root_right = find(left), find(right)
                if root_left != root_right:
                    parent[root_right] = root_left
    assigned = [None] * count
    root_ids = {}
    next_id = 0
    for index in core:
        root = find(index)
        if root not in root_ids:
            root_ids[root] = next_id
            next_id += 1
        assigned[index] = root_ids[root]
    for index in range(count):
        if assigned[index] is not None or not core:
            continue
        nearest = min(core, key=lambda other: distance[index, other])
        if distance[index, nearest] <= MAX_DISTANCE:
            assigned[index] = assigned[nearest]
    return assigned


def pairwise(labels, assigned):
    same_together = 0
    same_pairs = 0
    clustered_pairs = 0
    clustered_correct = 0
    for left in range(len(labels)):
        for right in range(left + 1, len(labels)):
            if labels[left] == labels[right]:
                same_pairs += 1
            if assigned[left] is None or assigned[right] is None:
                continue
            same_cluster = assigned[left] == assigned[right]
            same_person = labels[left] == labels[right]
            if same_cluster:
                clustered_pairs += 1
                clustered_correct += int(same_person)
            if same_person:
                same_together += int(same_cluster)
    return {
        "precision": (clustered_correct / clustered_pairs) if clustered_pairs else None,
        "recall": (same_together / same_pairs) if same_pairs else None,
        "clustered_photos": sum(item is not None for item in assigned),
        "clusters": len({item for item in assigned if item is not None}),
    }


def main() -> None:
    by_person = {}
    for path in sorted(SAMPLE.rglob("*.jpg")):
        by_person.setdefault(path.parent.name, []).append(path)
    people = sorted(by_person)
    print(f"embedding {sum(len(v) for v in by_person.values())} originals", flush=True)
    originals = {}
    for person in people:
        originals[person] = []
        for path in by_person[person]:
            found = embed(path)
            originals[person].append(found[0] if found else None)
            print(f"  original {person} {path.name} {'ok' if found else 'miss'}", flush=True)

    real_same = []
    real_diff = []
    for person, vectors in originals.items():
        present = [vector for vector in vectors if vector is not None]
        for left in range(len(present)):
            for right in range(left + 1, len(present)):
                real_same.append(float(1.0 - np.dot(present[left], present[right])))
    for left_i, left in enumerate(people):
        for right in people[left_i + 1 :]:
            left_vecs = [vector for vector in originals[left] if vector is not None]
            right_vecs = [vector for vector in originals[right] if vector is not None]
            if not left_vecs or not right_vecs:
                continue
            # Closest pair between two people is the dangerous one.
            distances = [
                float(1.0 - np.dot(a, b)) for a in left_vecs for b in right_vecs
            ]
            real_diff.append(min(distances))

    count_rows = []
    for keep in (1, 2, 3, 5, 10):
        labels = []
        vectors = []
        for person in people:
            chosen = [vector for vector in originals[person][:keep] if vector is not None]
            labels.extend([person] * len(chosen))
            vectors.extend(chosen)
        assigned = cluster(vectors) if vectors else []
        stats = pairwise(labels, assigned)
        people_grouped = 0
        for person in people:
            ids = [assigned[i] for i, label in enumerate(labels) if label == person and assigned[i] is not None]
            if ids:
                people_grouped += 1
        count_rows.append({"photos_per_person": keep, "people_grouped": people_grouped, **stats})
        print(f"count {keep}: {count_rows[-1]}", flush=True)

    condition_rows = []
    for condition_dir in sorted(path for path in CONDITIONS.iterdir() if path.is_dir()):
        detected = 0
        same_distances = []
        false_pairs = 0
        false_hits = 0
        compared = 0
        for person in people:
            path = condition_dir / f"{person}.jpg"
            found = embed(path)
            reference = originals[person][0]
            print(f"  {condition_dir.name} {person} {'ok' if found else 'miss'}", flush=True)
            if found is None or reference is None:
                continue
            detected += 1
            vector = found[0]
            same_distances.append(float(1.0 - np.dot(vector, reference)))
            compared += 1
            mistaken = False
            for other in people:
                if other == person:
                    continue
                other_ref = originals[other][0]
                if other_ref is None:
                    continue
                false_pairs += 1
                if float(1.0 - np.dot(vector, other_ref)) <= MAX_DISTANCE:
                    mistaken = True
            false_hits += int(mistaken)
        same_arr = np.asarray(same_distances) if same_distances else np.asarray([])
        condition_rows.append(
            {
                "condition": condition_dir.name,
                "photos": len(people),
                "detected": detected,
                "matched_same_person": int(np.sum(same_arr <= MAX_DISTANCE)) if same_arr.size else 0,
                "median_distance": float(np.median(same_arr)) if same_arr.size else None,
                "max_distance": float(np.max(same_arr)) if same_arr.size else None,
                "false_accept_photos": false_hits,
                "false_accept_pairs": false_pairs,
            }
        )
        print(condition_rows[-1], flush=True)

    def summarize(values):
        array = np.asarray(values, dtype=np.float64)
        return {
            "count": int(array.size),
            "min": float(array.min()) if array.size else None,
            "median": float(np.median(array)) if array.size else None,
            "p90": float(np.percentile(array, 90)) if array.size else None,
            "max": float(array.max()) if array.size else None,
            "within_0_5": int(np.sum(array <= MAX_DISTANCE)) if array.size else 0,
        }

    report = {
        "threshold": MAX_DISTANCE,
        "min_faces": MIN_FACES,
        "people": len(people),
        "real_photo_same_person": summarize(real_same),
        "real_photo_closest_other_person": summarize(real_diff),
        "photos_available": count_rows,
        "conditions": condition_rows,
    }
    print("RESULT " + json.dumps(report))


if __name__ == "__main__":
    main()

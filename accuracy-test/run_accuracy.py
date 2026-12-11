#!/usr/bin/env python3
"""Score Immich's face model on a labeled folder of photos.

This calls the local machine-learning service only. It does not upload
photos to the Immich library or to Google Drive.

Immich defaults mirrored here:
  detection model buffalo_l, minScore 0.7
  recognition model buffalo_l
  cluster when cosine distance <= 0.5
  a person cluster is created only when at least 3 faces are that close
"""

import json
import os
import uuid
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import numpy as np

SAMPLE = Path(os.environ.get("SAMPLE_DIR", "/photos"))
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
    boundary = "----immichaccuracy" + uuid.uuid4().hex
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


def embedding_of(payload: dict) -> tuple[np.ndarray, float, int] | None:
    faces = payload.get("facial-recognition") or []
    if isinstance(faces, dict):
        faces = faces.get("faces") or faces.get("items") or []
    parsed = []
    for face in faces:
        raw = face.get("embedding")
        if isinstance(raw, str):
            raw = json.loads(raw)
        vector = np.asarray(raw, dtype=np.float32)
        score = float(face.get("score") or 0)
        parsed.append((vector, score))
    if not parsed:
        return None
    parsed.sort(key=lambda item: item[1], reverse=True)
    vector, score = parsed[0]
    norm = np.linalg.norm(vector)
    if norm == 0:
        return None
    return vector / norm, score, len(parsed)


def cluster(vectors: list[np.ndarray]) -> list[int | None]:
    """Return a cluster id per face, or None when Immich would leave it unnamed.

    Core faces are those with at least MIN_FACES faces within MAX_DISTANCE,
    counting themselves. Core faces join by connected components. Other faces
    attach to the nearest core face inside the same distance, which is the
    default Immich rule (maxDistance 0.5, minFaces 3).
    """
    count = len(vectors)
    if count == 0:
        return []
    matrix = np.stack(vectors)
    similarity = matrix @ matrix.T
    distance = 1.0 - similarity
    np.fill_diagonal(distance, 0.0)

    neighbors = [np.flatnonzero(distance[index] <= MAX_DISTANCE) for index in range(count)]
    core = [index for index, near in enumerate(neighbors) if len(near) >= MIN_FACES]
    parent = {index: index for index in core}

    def find(index: int) -> int:
        while parent[index] != index:
            parent[index] = parent[parent[index]]
            index = parent[index]
        return index

    def union(left: int, right: int) -> None:
        left_root = find(left)
        right_root = find(right)
        if left_root != right_root:
            parent[right_root] = left_root

    for pos, left in enumerate(core):
        for right in core[pos + 1 :]:
            if distance[left, right] <= MAX_DISTANCE:
                union(left, right)

    assigned: list[int | None] = [None] * count
    root_ids: dict[int, int] = {}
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


def pairwise(labels: list[str], assigned: list[int | None]) -> dict[str, float | int]:
    same_person_pairs = 0
    same_person_together = 0
    both_clustered_same_person = 0
    clustered_pairs = 0
    clustered_pairs_correct = 0
    for left in range(len(labels)):
        if assigned[left] is None:
            continue
        for right in range(left + 1, len(labels)):
            if assigned[right] is None:
                continue
            same_cluster = assigned[left] == assigned[right]
            same_person = labels[left] == labels[right]
            if same_cluster:
                clustered_pairs += 1
                clustered_pairs_correct += int(same_person)
            if same_person:
                both_clustered_same_person += 1
                same_person_together += int(same_cluster)
    for left in range(len(labels)):
        for right in range(left + 1, len(labels)):
            if labels[left] == labels[right]:
                same_person_pairs += 1
    precision = clustered_pairs_correct / clustered_pairs if clustered_pairs else 0.0
    recall_clustered = (
        same_person_together / both_clustered_same_person if both_clustered_same_person else 0.0
    )
    recall_all = same_person_together / same_person_pairs if same_person_pairs else 0.0
    return {
        "clustered_pairs": clustered_pairs,
        "precision": precision,
        "recall_among_clustered": recall_clustered,
        "recall_including_misses": recall_all,
        "same_person_pairs": same_person_pairs,
    }


def main() -> None:
    photos = sorted(SAMPLE.rglob("*.jpg"))
    if len(photos) != 200:
        raise SystemExit(f"Expected 200 photos, found {len(photos)} in {SAMPLE}")

    labels: list[str] = []
    vectors: list[np.ndarray] = []
    missed: list[str] = []
    extra_faces = 0
    for index, path in enumerate(photos, start=1):
        payload = post_image(path)
        found = embedding_of(payload)
        print(f"[{index}/{len(photos)}] {path.parent.name}/{path.name} faces={0 if found is None else found[2]}", flush=True)
        if found is None:
            missed.append(f"{path.parent.name}/{path.name}")
            continue
        _vector, _score, face_count = found
        extra_faces += max(0, face_count - 1)
        labels.append(path.parent.name)
        vectors.append(found[0])

    assigned = cluster(vectors)
    groups: dict[int, list[str]] = {}
    for label, cluster_id in zip(labels, assigned):
        if cluster_id is None:
            continue
        groups.setdefault(cluster_id, []).append(label)

    per_person = []
    for person in sorted(set(labels)):
        indexes = [i for i, label in enumerate(labels) if label == person]
        ids = [assigned[i] for i in indexes]
        clustered = [item for item in ids if item is not None]
        majority = None
        majority_count = 0
        if clustered:
            majority = max(set(clustered), key=clustered.count)
            majority_count = clustered.count(majority)
        per_person.append(
            {
                "person": person,
                "detected": len(indexes),
                "clustered": len(clustered),
                "in_main_cluster": majority_count,
                "distinct_clusters": len(set(clustered)),
            }
        )

    mixed = []
    for cluster_id, members in sorted(groups.items()):
        identities = sorted(set(members))
        if len(identities) > 1:
            mixed.append({"cluster": cluster_id, "identities": identities, "size": len(members)})

    report = {
        "photos": len(photos),
        "faces_detected": len(vectors),
        "no_face": missed,
        "extra_faces_ignored": extra_faces,
        "clustered_photos": sum(item is not None for item in assigned),
        "left_unnamed": sum(item is None for item in assigned),
        "clusters": len(groups),
        "true_people_detected": len(set(labels)),
        "mixed_clusters": mixed,
        "pairwise": pairwise(labels, assigned),
        "per_person": per_person,
    }
    print("RESULT " + json.dumps(report))


if __name__ == "__main__":
    main()

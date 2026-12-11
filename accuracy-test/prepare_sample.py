#!/usr/bin/env python3
"""Extract 20 public-figure identities, 10 photos each, from the LFW archive."""

import tarfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ARCHIVE = ROOT / "lfw.tgz"
OUT = ROOT / "sample"
PEOPLE = [
    "George_W_Bush",
    "Colin_Powell",
    "Tony_Blair",
    "Donald_Rumsfeld",
    "Gerhard_Schroeder",
    "Ariel_Sharon",
    "Hugo_Chavez",
    "Junichiro_Koizumi",
    "Jean_Chretien",
    "John_Ashcroft",
    "Serena_Williams",
    "Jacques_Chirac",
    "Vladimir_Putin",
    "Luiz_Inacio_Lula_da_Silva",
    "Gloria_Macapagal_Arroyo",
    "Jennifer_Capriati",
    "Arnold_Schwarzenegger",
    "Lleyton_Hewitt",
    "Laura_Bush",
    "Hans_Blix",
]
PER_PERSON = 10


def main() -> None:
    kept = {name: 0 for name in PEOPLE}
    OUT.mkdir(parents=True, exist_ok=True)
    with tarfile.open(ARCHIVE, "r:gz") as archive:
        for member in archive:
            parts = member.name.split("/")
            if len(parts) != 3 or not parts[-1].lower().endswith(".jpg"):
                continue
            person = parts[1]
            if person not in kept or kept[person] >= PER_PERSON:
                continue
            target = OUT / person / parts[-1]
            target.parent.mkdir(parents=True, exist_ok=True)
            source = archive.extractfile(member)
            if source is None:
                continue
            target.write_bytes(source.read())
            kept[person] += 1
            if all(count == PER_PERSON for count in kept.values()):
                break
    missing = [name for name, count in kept.items() if count != PER_PERSON]
    if missing:
        raise SystemExit(f"Incomplete sample: {missing}")
    print(f"Wrote {sum(kept.values())} photos in {OUT}")


if __name__ == "__main__":
    main()

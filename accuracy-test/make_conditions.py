#!/usr/bin/env python3
"""Build one controlled variant of each person's first photo."""

from io import BytesIO
from pathlib import Path

from PIL import Image, ImageDraw, ImageEnhance, ImageFilter

ROOT = Path(__file__).resolve().parent
SAMPLE = ROOT / "sample"
OUT = ROOT / "conditions"


def first_photo(person_dir: Path) -> Path:
    return sorted(person_dir.glob("*.jpg"))[0]


def jpeg_crushed(image: Image.Image) -> Image.Image:
    buffer = BytesIO()
    image.save(buffer, format="JPEG", quality=8)
    buffer.seek(0)
    return Image.open(buffer).convert("RGB")


def main() -> None:
    people = sorted(path for path in SAMPLE.iterdir() if path.is_dir())
    if len(people) != 20:
        raise SystemExit(f"Expected 20 people, found {len(people)}")
    written = 0
    for person_dir in people:
        image = Image.open(first_photo(person_dir)).convert("RGB")
        width, height = image.size
        dark = ImageEnhance.Brightness(image).enhance(0.22)
        bright = ImageEnhance.Brightness(image).enhance(2.4)
        blur = image.filter(ImageFilter.GaussianBlur(radius=7))
        tiny = image.resize((32, 32), Image.Resampling.BILINEAR)
        low_res = tiny.resize((width, height), Image.Resampling.NEAREST)
        covered = image.copy()
        draw = ImageDraw.Draw(covered)
        draw.rectangle([0, int(height * 0.28), width, int(height * 0.55)], fill=(0, 0, 0))
        rotated = image.rotate(35, expand=True, fillcolor=(127, 127, 127))
        distant = Image.new("RGB", (width, height), (170, 170, 170))
        face = image.resize((max(20, width // 5), max(20, height // 5)), Image.Resampling.BILINEAR)
        distant.paste(face, ((width - face.width) // 2, (height - face.height) // 2))
        partial = Image.new("RGB", (width, height), (20, 20, 20))
        partial.paste(image.crop((0, 0, int(width * 0.5), height)), (0, 0))
        variants = {
            "original": image,
            "dark": dark,
            "bright": bright,
            "blur": blur,
            "low_resolution": low_res,
            "heavy_jpeg": jpeg_crushed(image),
            "eyes_covered": covered,
            "rotated": rotated,
            "distant": distant,
            "half_face": partial,
        }
        for name, variant in variants.items():
            destination = OUT / name / f"{person_dir.name}.jpg"
            destination.parent.mkdir(parents=True, exist_ok=True)
            variant.save(destination, format="JPEG", quality=90)
            written += 1
    print(f"Wrote {written} variants in {OUT}")


if __name__ == "__main__":
    main()

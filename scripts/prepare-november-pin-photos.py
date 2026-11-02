"""Crop only the supplied Disney release sheets; do not generate substitute artwork."""
import json
from pathlib import Path
from PIL import Image

root = Path(__file__).resolve().parents[1]
sources = [
    "FB_IMG_1793587839996_1793587900934.jpg",
    "FB_IMG_1793587843243_1793587911744.jpg",
    "FB_IMG_1793587845722_1793587911749.jpg",
    "FB_IMG_1793587848201_1793587911752.jpg",
]
out = root / "generated-artifacts/november-pin-photos"
out.mkdir(parents=True, exist_ok=True)
images = {}
for n, filename in enumerate(sources, 1):
    path = root / "attached_assets" / filename
    images[n] = Image.open(path).convert("RGB")
    (out / f"source-{n}.jpg").write_bytes(path.read_bytes())
rows = json.loads((root / "lib/api-zod/src/reference-data/november-pins-2026.json").read_text())
for slug, name, day, price, resort, sheet, x, y, w, h, notes in rows:
    images[sheet].crop((x, y, x+w, y+h)).save(out / f"{slug}.jpg", quality=95)
print(f"Prepared {len(rows)} cropped product images and {len(sources)} original source sheets.")

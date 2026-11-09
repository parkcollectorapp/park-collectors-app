"""Crop owner-supplied actual pins, preserving every pin's full floral border."""
from pathlib import Path
from PIL import Image, ImageOps, ImageDraw

root = Path(__file__).resolve().parents[1]
out = root / "generated-artifacts/gamestop-villains-floral"
out.mkdir(parents=True, exist_ok=True)
source = ImageOps.exif_transpose(Image.open(root / "attached_assets/20261108_193535_1794195895300.jpg")).convert("RGB")
boxes = {
    "maleficent": (198, 85, 383, 302),
    "ursula": (390, 85, 569, 298),
    "yzma": (574, 90, 766, 305),
    "evil-queen": (160, 330, 410, 614),
    "hades": (414, 328, 680, 622),
    "dr-facilier": (695, 330, 1008, 638),
}
sheet = Image.new("RGB", (900, 680), "#211f43")
for i, (name, box) in enumerate(boxes.items()):
    # The reviewed layout uses a 1024 × 768 preview; crop the full-resolution
    # original using proportional coordinates, not unscaled preview pixels.
    full_box = tuple(round(value * (source.width / 1024 if axis % 2 == 0 else source.height / 768)) for axis, value in enumerate(box))
    pin = source.crop(full_box)
    pin.save(out / f"{name}.jpg", quality=95)
    preview = ImageOps.contain(pin, (280, 300))
    x, y = (i % 3) * 300, (i // 3) * 340
    sheet.paste(preview, (x + (300 - preview.width) // 2, y))
    ImageDraw.Draw(sheet).text((x + 15, y + 310), name, fill="white")
source.save(out / "set.jpg", quality=95)
package = ImageOps.exif_transpose(Image.open(root / "attached_assets/Scan_20261108_174102_1794195875602.jpg")).convert("RGB")
package.save(out / "package.jpg", quality=95)
sheet.save(out / "contact-sheet.jpg", quality=90)
print(f"Prepared six individual pins, full set and packaging in {out.relative_to(root)}")

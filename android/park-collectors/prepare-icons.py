"""Generate Android launcher resources from the current, owner-provided website icon."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT.parents[1] / "artifacts/popcorn-collectors/public/icon-512.png"
RES = ROOT / "app/src/main/res"
image = Image.open(SOURCE).convert("RGBA")
for density, size in (("mdpi", 48), ("hdpi", 72), ("xhdpi", 96),
                      ("xxhdpi", 144), ("xxxhdpi", 192)):
    destination = RES / f"mipmap-{density}"
    destination.mkdir(parents=True, exist_ok=True)
    image.resize((size, size), Image.Resampling.LANCZOS).save(destination / "ic_launcher.png")

# Keep the complete logo inside Android's adaptive-icon safe area, not cropped by the mask.
destination = RES / "drawable-nodpi"
destination.mkdir(parents=True, exist_ok=True)
foreground = Image.new("RGBA", (432, 432), (0, 0, 0, 0))
foreground.alpha_composite(image.resize((264, 264), Image.Resampling.LANCZOS), (84, 84))
foreground.save(destination / "icon_foreground.png")
print("Generated launcher icons from:", SOURCE.relative_to(ROOT.parents[1]))

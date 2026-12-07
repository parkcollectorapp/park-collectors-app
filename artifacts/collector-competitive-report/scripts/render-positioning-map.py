import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parents[1]
DATA = json.loads((ROOT / "public/report-data.json").read_text())
OUT = ROOT / "public/positioning-map.png"
W, H = 1500, 920
BG = "#F7F5F0"
INK = "#17223B"
MUTED = "#687184"
GRID = "#D9DDE5"
GOLD = "#C69B47"
BLUE = "#335D92"
TEAL = "#4B817F"
ROSE = "#A36568"

font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
bold_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
try:
    font = ImageFont.truetype(font_path, 28)
    small = ImageFont.truetype(font_path, 23)
    title = ImageFont.truetype(bold_path, 35)
    label = ImageFont.truetype(bold_path, 25)
except OSError:
    font = ImageFont.load_default()
    small = font
    title = font
    label = font

im = Image.new("RGB", (W, H), BG)
d = ImageDraw.Draw(im)
d.text((100, 46), "Positioning by collector breadth and workflow depth", fill=INK, font=title)

left, top, right, bottom = 180, 150, 1360, 760
for n in range(6):
    x = left + (right - left) * n / 5
    y = top + (bottom - top) * n / 5
    d.line((x, top, x, bottom), fill=GRID, width=2)
    d.line((left, y, right, y), fill=GRID, width=2)

d.rectangle((left, top, right, bottom), outline=INK, width=3)
d.text((left, bottom + 38), "Pin / single-hobby focus", fill=MUTED, font=small)
d.text((right - 270, bottom + 38), "Multi-category / parks", fill=MUTED, font=small)
d.text((32, top + 40), "High", fill=MUTED, font=small)
d.text((45, bottom - 18), "Low", fill=MUTED, font=small)
d.multiline_text((28, top + 210), "Catalog +\ncollection +\nexchange", fill=MUTED, font=small, spacing=6)
d.multiline_text((28, bottom - 110), "Reference\nonly", fill=MUTED, font=small, spacing=6)

colors = {
    "The Park Collectors App": GOLD,
    "MagicPin": BLUE,
    "PIN & POP": TEAL,
    "PinPics": ROSE,
    "hobbyDB": "#667A9A",
    "eBay": "#7C7587",
}

for p in DATA["map"]["points"]:
    x = left + (right - left) * p["x"] / 10
    y = bottom - (bottom - top) * p["y"] / 10
    color = colors[p["name"]]
    r = 17 if p["name"] == "The Park Collectors App" else 13
    d.ellipse((x - r, y - r, x + r, y + r), fill=color, outline="white", width=4)
    if p["name"] == "The Park Collectors App":
        d.rounded_rectangle((x - 205, y - 70, x - 24, y - 28), radius=12, fill="#FFF7E4", outline=GOLD, width=2)
        d.text((x - 190, y - 66), "The Park Collectors App", fill=INK, font=label)
    elif p["name"] == "MagicPin":
        d.text((x + 22, y - 42), p["name"], fill=INK, font=label)
    elif p["name"] == "PIN & POP":
        d.text((x + 22, y + 12), p["name"], fill=INK, font=label)
    elif p["name"] == "PinPics":
        d.text((x + 24, y + 12), p["name"], fill=INK, font=label)
    elif p["name"] == "hobbyDB":
        d.text((x + 22, y - 38), p["name"], fill=INK, font=label)
    else:
        d.text((x + 22, y + 10), p["name"], fill=INK, font=label)

d.text((100, 865), "Directional placement, not measured. Sources [1–11].", fill=MUTED, font=small)
im.save(OUT, optimize=True)

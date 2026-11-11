"""Cut out the owner-selected Epcot pin photo without its display packaging.

Usage: python scripts/cutout-epcot-digitize-pin.py SOURCE.jpg OUTPUT.png
The outline traces the original photograph at a reference width of 1024 pixels.
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

outline = [
    (247,310),(497,181),(508,178),(520,181),(772,307),
    (779,305),(791,302),(804,307),(813,318),(815,331),
    (838,331),(843,314),(854,304),(867,302),(879,308),
    (886,321),(886,333),(881,343),(868,350),(865,374),
    (865,602),(877,608),(886,598),(900,596),(914,601),
    (925,612),(931,625),(930,638),(922,649),(909,653),
    (906,670),(895,684),(879,694),(862,698),(846,694),
    (833,686),(779,714),(777,735),(779,765),
    (773,791),(762,808),(747,816),(733,815),(717,807),
    (679,770),(659,791),(672,800),(672,831),(680,849),
    (676,864),(705,872),(718,882),(697,900),(709,923),
    (712,941),(676,932),(652,928),(629,920),(622,905),
    (419,904),(412,916),(390,920),(355,931),(312,940),
    (319,918),(329,900),(302,882),(301,875),(316,868),
    (347,861),(346,836),(379,830),(378,797),(351,793),
    (325,770),(289,804),(274,814),(258,815),(247,808),
    (238,791),(235,770),(237,741),(242,717),(202,696),
    (182,695),(163,689),(135,690),(121,680),(111,666),
    (108,650),(97,644),(93,633),(94,620),(102,609),
    (114,603),(126,603),(137,610),(144,626),(164,625),
    (173,611),(184,603),(198,605),(209,613),(212,628),
    (209,640),(218,640),(220,384),(201,397),(184,397),
    (169,392),(155,383),(147,369),(145,352),(136,340),
    (136,325),(141,314),(153,306),(166,306),(177,311),
    (181,323),(182,331),(210,331),(214,316),(224,307),
    (237,306),
]
image = Image.open(sys.argv[1]).convert("RGBA")
scale = image.width / 1024
mask = Image.new("L", image.size)
ImageDraw.Draw(mask).polygon(
    [(round(x * scale), round(y * scale)) for x, y in outline], fill=255
)
image.putalpha(mask.filter(ImageFilter.GaussianBlur(0.6)))
image = image.crop(image.getchannel("A").getbbox())
image.thumbnail((1000, 1000), Image.Resampling.LANCZOS)
result = Image.new("RGBA", (image.width + 16, image.height + 16))
result.paste(image, (8, 8))
output = Path(sys.argv[2])
output.parent.mkdir(parents=True, exist_ok=True)
result.save(output, optimize=True)
assert result.getchannel("A").getextrema() == (0, 255)
print(f"Saved transparent pin: {result.width} × {result.height}")

"""Crop the three park pins in the owner-uploaded strip; do not invent detail."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

source = Image.open("attached_assets/0_digitize_disney_pins_1794370856274.JPG").convert("RGB")
out = Path("generated-artifacts/digitize-park-photos")
out.mkdir(parents=True, exist_ok=True)
pins = {
    "2026-pins-105": ((12, 14, 162, 145), [
        (23,49),(30,44),(36,47),(86,18),(96,23),(139,46),(146,43),
        (152,48),(150,58),(150,96),(158,98),(158,105),(150,112),
        (140,110),(127,118),(123,131),(107,129),(104,132),(67,132),
        (66,127),(45,130),(40,124),(40,114),(29,108),(21,111),
        (16,107),(17,99),(24,97),
    ]),
    "2026-pins-090": ((17, 164, 168, 287), [
        (27,195),(34,190),(39,194),(85,167),(94,170),(143,192),
        (152,190),(158,196),(157,203),(157,246),(165,248),
        (163,256),(156,261),(148,258),(133,269),(128,277),
        (116,275),(110,277),(70,277),(65,274),(50,278),(46,272),
        (33,263),(24,264),(21,255),(23,249),(29,249),
    ]),
    "2026-pins-066": ((17, 310, 170, 439), [
        (28,341),(38,337),(42,340),(89,313),(98,315),(146,339),
        (154,338),(159,344),(156,352),(156,387),(166,393),
        (164,402),(154,405),(146,402),(134,413),(131,425),
        (117,421),(111,426),(73,426),(68,423),(53,427),
        (48,424),(44,413),(33,407),(26,409),(21,402),(21,394),
        (28,391),
    ]),
}
preview = Image.new("RGB", (510, 330), "#b7804b")
for i, (pin_id, (box, outline)) in enumerate(pins.items()):
    crop = source.crop(box)
    crop.save(out / f"{pin_id}-catalog.jpg", quality=95)
    pin = source.convert("RGBA")
    mask = Image.new("L", source.size)
    ImageDraw.Draw(mask).polygon(outline, fill=255)
    pin.putalpha(mask.filter(ImageFilter.GaussianBlur(0.3)))
    pin = pin.crop(pin.getchannel("A").getbbox())
    transparent = Image.new("RGBA", (pin.width + 8, pin.height + 8))
    transparent.paste(pin, (4, 4))
    transparent.save(out / f"{pin_id}-board.png", optimize=True)
    preview.paste(crop, (i * 170, 0))
    preview.paste(transparent, (i * 170, 170), transparent)
    assert transparent.getchannel("A").getextrema() == (0, 255)
    print(pin_id, "catalog", crop.size, "board", transparent.size)
preview.save(out / "review.jpg", quality=95)

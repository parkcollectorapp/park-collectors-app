"""Finish reviewed pin cutouts without changing any catalog source photographs.

Run after background removal into generated-artifacts/pin-board-cutouts.
Boxed Digitize photos need explicit masks because automatic removal keeps the box.
Coordinates below trace the visible collectible, never reconstruct obscured areas.
"""
import json
from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path("generated-artifacts/pin-board-cutouts")
# Reviewed against each original rendered at 1024 pixels wide.
OUTLINES = {
    "2026-pins-066": [
        (176,345),(174,326),(184,317),(204,315),(218,323),(224,339),
        (244,339),(245,322),(260,316),(275,322),(282,337),(277,354),
        (326,334),(320,313),(328,304),(324,286),(337,277),(343,284),
        (357,269),(373,265),(372,251),(385,250),(377,234),(380,227),
        (396,232),(395,211),(403,206),(415,217),(432,198),(448,189),
        (470,187),(474,168),(481,184),(499,213),(531,218),(551,226),
        (575,226),(606,222),(641,223),(646,242),(658,252),(662,267),
        (672,278),(663,296),(668,316),(662,326),(673,336),(672,342),
        (732,339),(738,321),(752,315),(769,320),(778,336),(796,336),
        (804,319),(821,316),(837,326),(840,343),(832,358),(818,370),
        (819,579),(841,586),(855,579),(871,584),(880,600),(876,618),
        (865,630),(865,646),(854,662),(838,668),(822,665),(804,656),
        (739,689),(738,736),(724,765),(699,770),(682,750),(651,762),
        (642,776),(617,773),(605,760),(399,760),(378,771),(353,772),
        (340,761),(317,770),(298,768),(289,751),(283,720),(284,685),
        (273,646),(253,621),(246,592),(237,580),(221,580),(208,566),
        (198,556),(194,395),(179,376),
    ],
    "2026-pins-084": [
        (181,335),(186,322),(201,315),(218,323),(226,338),(246,339),
        (250,321),(265,316),(281,326),(285,344),(277,358),(395,302),
        (399,259),(390,243),(393,225),(393,144),(414,122),(431,125),
        (440,113),(465,122),(475,139),(489,189),(501,210),(520,218),
        (550,214),(574,212),(592,221),(595,256),(582,300),(637,338),
        (649,372),(639,404),(636,437),(603,452),(600,486),(737,351),
        (736,335),(750,324),(767,329),(774,344),(796,344),(804,326),
        (821,329),(834,340),(838,354),(826,365),(814,380),(811,584),
        (826,590),(841,584),(859,591),(870,605),(865,624),(850,638),
        (845,658),(828,671),(811,668),(792,658),(725,690),(730,716),
        (725,749),(709,768),(693,767),(662,750),(618,777),(617,804),
        (391,804),(386,777),(351,750),(330,759),(309,768),(289,758),
        (282,731),(271,714),(265,682),(271,653),(272,618),(275,595),
        (269,569),(254,538),(225,514),(201,495),(200,396),(187,381),
    ],
    "2026-pins-090": [
        (180,343),(184,329),(198,322),(214,327),(221,345),(242,346),
        (251,327),(265,324),(278,335),(281,354),(274,367),(368,322),
        (386,298),(412,275),(445,257),(478,251),(510,252),(540,263),
        (573,277),(601,307),(628,345),(646,386),(653,415),(649,443),
        (634,461),(721,341),(727,320),(744,316),(760,323),(768,341),
        (785,340),(793,320),(810,318),(822,329),(827,344),(823,360),
        (812,374),(806,571),(824,579),(837,570),(851,574),(861,588),
        (859,607),(846,621),(841,640),(826,653),(808,651),(793,641),
        (730,673),(734,710),(731,739),(715,757),(696,755),(665,739),
        (620,744),(620,784),(394,785),(390,748),(349,733),(324,752),
        (303,762),(287,757),(279,743),(275,716),(275,681),(284,645),
        (267,618),(252,615),(245,591),(230,581),(215,583),(212,571),
        (209,394),(193,382),(185,370),
    ],
}

ids = [r["id"] for r in json.loads((ROOT / "sources.json").read_text())
       if r["id"] not in ("gamestop-aristocats-musical-notes-scat-cat",
                           "gamestop-aristocats-musical-notes-cool-cat")]
out = ROOT / "finished"
out.mkdir(exist_ok=True)
for pin_id in ids:
    image = Image.open(ROOT / f"{pin_id}.png").convert("RGBA")
    if pin_id == "gamestop-aristocats-musical-notes-berlioz":
        # Exclude a disconnected fragment of the printed box above the real pin.
        image = image.crop((0, round(image.height * .43), image.width, image.height))
    if pin_id in OUTLINES:
        image = Image.open(ROOT / f"{pin_id}.jpg").convert("RGBA")
        scale = image.width / 1024
        mask = Image.new("L", image.size)
        ImageDraw.Draw(mask).polygon(
            [(round(x * scale), round(y * scale)) for x, y in OUTLINES[pin_id]],
            fill=255,
        )
        image.putalpha(mask.filter(ImageFilter.GaussianBlur(0.6)))
    # Trim the empty photographic margins so each pin fills its board space.
    bbox = image.getchannel("A").point(lambda a: 255 if a > 20 else 0).getbbox()
    if not bbox:
        raise ValueError(f"No pin foreground found: {pin_id}")
    image = image.crop(bbox)
    image.thumbnail((1000, 1000), Image.Resampling.LANCZOS)
    result = Image.new("RGBA", (image.width + 16, image.height + 16))
    result.paste(image, (8, 8))
    result.save(out / f"{pin_id}.png", optimize=True)
    assert result.getchannel("A").getextrema() == (0, 255), pin_id
    print(pin_id, result.size)

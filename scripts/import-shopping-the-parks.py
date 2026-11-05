"""Import reviewed public retailer listings without guessing release data.

Usage: python scripts/import-shopping-the-parks.py <products.json> <existing.json>
       <pin-review.json> <first-review.json> <nonpin-review.json>

Inputs are research snapshots; writes a bundled reference catalog and a complete
CSV decision report. Existing catalog files and member data are never changed.
"""
import collections
import csv
import html
import json
import pathlib
import re
import sys
import unicodedata
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

ROOT = pathlib.Path(__file__).resolve().parents[1]
OBSERVED = "2026-11-05"


def normalized(title):
    text = unicodedata.normalize("NFKD", html.unescape(title)).lower().replace("&", " and ")
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def category(product):
    title = product["title"].lower()
    if "medallion" in title:
        return "medallions"
    if product["product_type"] == "Disney Pin" or re.search(r"\bpin\b", title):
        return "pins"
    if product["product_type"] == "Minnie Mouse Ears Headband":
        return "ears"
    if "loungefly" in title:
        return "loungefly"
    return None


def image_url(product):
    # Link to the source CDN, never copy product photography into our storage.
    parts = urlsplit(product["images"][0]["src"])
    params = dict(parse_qsl(parts.query))
    params.update(width="800", format="jpg")  # HEIC sources also work in browsers.
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(params), ""))


def source_resorts(product):
    text = html.unescape(product["title"] + " " + product["body_html"]).lower()
    resorts = []
    if re.search(r"walt disney world|\bwdw\b|epcot|magic kingdom|hollywood studios|animal kingdom|disney springs", text):
        resorts.append("Walt Disney World")
    if "disneyland paris" in text:
        resorts.append("Disneyland Paris")
    elif "disneyland" in text:
        resorts.append("Disneyland Resort")
    if "disney cruise" in text:
        resorts.append("Disney Cruise Line")
    return resorts


def run(paths):
    products, existing, pin_review, first_review, nonpin_review = [
        json.loads(pathlib.Path(path).read_text()) for path in paths
    ]
    # A repeat import must compare against the other catalogs, not treat its
    # own prior output as new duplicates and accidentally empty that output.
    existing = [row for row in existing if not row["id"].startswith("stp-")]
    known_ids = {row["id"] for row in existing}
    holds = {}
    for row in pin_review:
        if row["possibleDuplicate"]:
            holds[row["product"]] = (row["existingId"], row["reason"])
    for row in first_review:
        holds[row["product"]] = (row["existingId"], row["reason"])
    for row in nonpin_review:
        if row["status"] != "new":
            holds[row["product"]] = (row["existingId"], row["reason"])

    # Do not treat a semantic review as proof of identity. These are withheld,
    # not merged; some suggestions refer to different characters/sets.
    # Additional title matches found while reviewing the complete source.
    for product_id, existing_id in {
        "10364672704569": "2026-medallions-106",  # Mike & Sulley
        "10364672180281": "2026-medallions-029",  # Crush & Dory
        "10366363336761": "2026-medallions-017",  # Princess design needs photo review
    }.items():
        holds[product_id] = (existing_id, "Possible differently named design; withheld for photo comparison.")
    # New designs explicitly absent from the existing catalog. A Belle princess
    # medallion cannot be matched to Princess Merida by the character name alone.
    for product_id in ["10386641256505"]:
        holds.pop(product_id, None)

    seen_titles = {}
    seen_images = {}
    existing_titles = {(row["category"], normalized(row["name"])): row["id"] for row in existing}
    existing_images = {(row["category"], urlsplit(row["imageUrl"]).path): row["id"] for row in existing}
    records, audit = [], []
    for product in products:
        cat = category(product)
        if not cat:
            continue
        pid = str(product["id"])
        title = html.unescape(product["title"]).strip()
        source = "https://shoppingtheparks.com/products/" + product["handle"]
        row = {"source_id": pid, "category": cat, "name": title, "status": "", "related_id": "", "reason": "", "source_url": source}
        key = (cat, normalized(title))
        image_key = (cat, urlsplit(product["images"][0]["src"]).path) if product["images"] else None
        if key in seen_titles or (image_key and image_key in seen_images):
            row.update(status="duplicate_source_listing", related_id=seen_titles.get(key) or seen_images[image_key],
                       reason="Same normalized product title or exact source image already encountered.")
        elif key in existing_titles or (image_key and image_key in existing_images):
            row.update(status="existing_catalog_entry", related_id=existing_titles.get(key) or existing_images[image_key],
                       reason="Same normalized catalog title or exact source image.")
        elif pid in holds:
            match, reason = holds[pid]
            if match and match not in known_ids:
                raise ValueError("Review referenced an unknown catalog ID: " + match)
            row.update(status="withheld_possible_duplicate", related_id=match,
                       reason="Possible differently named entry flagged during comparison; photo review required before importing. Not a confirmed match.")
        elif not product["images"]:
            row.update(status="withheld_missing_photo", reason="Source does not supply a photo.")
        else:
            record_id = "stp-" + cat + "-" + pid
            records.append({
                "id": record_id, "category": cat, "name": title,
                # Product publication dates and years in commemorative titles
                # are not reliable evidence of the original release date/year.
                "year": None, "resorts": source_resorts(product), "location": "",
                "releaseDate": None, "reportedOn": OBSERVED, "listingEvidence": True,
                "price": None,
                "notes": "Verified retailer product listing. Original release date, release year, and original retail price have not been verified. Shop prices are resale asking prices, not original retail prices. Availability can change.",
                "imageUrl": image_url(product), "imageCredit": "Shopping the Parks",
                "sourceUrl": source, "sourceTitle": title + " — Shopping the Parks",
            })
            row.update(status="added", related_id=record_id, reason="No duplicate identified in existing catalog review.")
        seen_titles.setdefault(key, row["related_id"] or pid)
        if image_key:
            seen_images.setdefault(image_key, row["related_id"] or pid)
        audit.append(row)

    output = ROOT / "lib/api-zod/src/reference-data/shoppingTheParks.json"
    output.write_text(json.dumps(records, ensure_ascii=False, indent=2) + "\n")
    report = ROOT / "reports/shopping-the-parks-catalog-review.csv"
    report.parent.mkdir(parents=True, exist_ok=True)
    with report.open("w", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=list(audit[0]))
        writer.writeheader()
        writer.writerows(audit)
    print(json.dumps({
        "sourceProducts": len(products), "targetProducts": len(audit),
        "added": dict(collections.Counter(row["category"] for row in records)),
        "decisions": dict(collections.Counter(row["status"] for row in audit)),
        "report": str(report.relative_to(ROOT)),
    }, indent=2))


if __name__ == "__main__":
    run(sys.argv[1:])

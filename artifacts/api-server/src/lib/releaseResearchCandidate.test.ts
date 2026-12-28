import assert from "node:assert/strict";
import { test } from "node:test";
import { extractVerifiedReleaseCandidate } from "./releaseResearchCandidate";

const now = new Date("2026-11-20T15:00:00-05:00");
const base = {
  url: "https://disneyparksblog.com/parks/figment-sweater-bucket",
  title: "2026 Figment Holiday Sweater Popcorn Bucket debuts at EPCOT",
  summary: "The brand-new design will be available November 27, 2026 at EPCOT for $34.99.",
  sourceImageUrl: "https://cdn.example.com/figment-bucket.jpg",
};

test("extracts only source-backed fields from an official park announcement", () => {
  assert.deepEqual(extractVerifiedReleaseCandidate(base, now), {
    category: "buckets",
    name: "2026 Figment Holiday Sweater Popcorn Bucket",
    year: 2026,
    resort: "Walt Disney World",
    location: "EPCOT",
    releaseDate: "2026-11-27",
    price: "$34.99",
    imageUrl: "https://cdn.example.com/figment-bucket.jpg",
  });
});

test("leaves secondary sources, re-releases, vague dates, and unnamed locations for review", () => {
  assert.equal(extractVerifiedReleaseCandidate({ ...base, url: "https://wdwnt.com/new-bucket" }, now), null);
  assert.equal(extractVerifiedReleaseCandidate({ ...base, summary: "The returning bucket will be available November 27, 2026 at EPCOT." }, now), null);
  assert.equal(extractVerifiedReleaseCandidate({ ...base, summary: "The brand-new design is coming to EPCOT this holiday season." }, now), null);
  assert.equal(extractVerifiedReleaseCandidate({
    ...base,
    title: "2026 Figment Holiday Sweater Popcorn Bucket debuts",
    summary: "The brand-new design will be available November 27, 2026.",
  }, now), null);
});

test("monitor can opt into its four trusted sources without changing the default publisher allowlist", () => {
  const finding = { ...base, url: "https://www.wdwnt.com/new-bucket" };
  assert.equal(extractVerifiedReleaseCandidate(finding, now), null);
  assert.equal(
    extractVerifiedReleaseCandidate(finding, now, {
      trustedDomains: ["disneyparksblog.com", "disneyfoodblog.com", "wdwnt.com", "mickeyviews.com"],
      categories: ["buckets"],
    })?.category,
    "buckets",
  );
  assert.equal(
    extractVerifiedReleaseCandidate({
      ...finding,
      title: "2026 Figment Pin Set debuts at EPCOT",
    }, now, {
      trustedDomains: ["wdwnt.com"],
      categories: ["buckets"],
    }),
    null,
  );
});

test("categorizes official pins and ice cream buckets without guessing from search scope", () => {
  const pin = extractVerifiedReleaseCandidate({
    ...base,
    title: "2026 Figment Mystery Pin Set debuts at EPCOT",
    summary: "The new design will be available November 27, 2026 at EPCOT.",
  }, now);
  assert.equal(pin?.category, "pins");
  assert.equal(pin?.name, "2026 Figment Mystery Pin Set");

  const iceCream = extractVerifiedReleaseCandidate({
    ...base,
    title: "2026 Mickey Ice Cream Bucket debuts at Magic Kingdom",
    summary: "The brand-new design will be available November 27, 2026 at Magic Kingdom.",
  }, now);
  assert.equal(iceCream?.category, "ice-cream-buckets");
  assert.equal(iceCream?.location, "Magic Kingdom");
});

test("keeps prior-month releases out of the current New Releases feed", () => {
  assert.equal(extractVerifiedReleaseCandidate({
    ...base,
    summary: "The brand-new design was available October 27, 2026 at EPCOT.",
  }, now), null);
});

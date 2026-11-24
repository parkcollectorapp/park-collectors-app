import assert from "node:assert/strict";
import test from "node:test";
import { parsePhotoIdentification, parsePhotoMatchKeys, type PhotoCatalogCandidate } from "./catalogPhotoIdentification";

const bucket: PhotoCatalogCandidate = {
  key: "bucket:42",
  id: "42",
  kind: "bucket",
  category: "buckets",
  name: "Casey Jr. Circus Train",
  year: 2019,
  context: "Magic Kingdom",
  imageUrl: null,
  notes: "",
};
const candidates = new Map([[bucket.key, bucket]]);

test("photo match parsing drops unknown and duplicate catalog identifiers", () => {
  const matches = parsePhotoMatchKeys(JSON.stringify({ matches: [
    { key: "made-up:item", reason: "Not a real catalog item." },
    { key: bucket.key, reason: "Train shape and whistle match." },
    { key: bucket.key, reason: "Duplicate." },
  ] }), candidates);
  assert.deepEqual(matches, [{ candidate: bucket, reason: "Train shape and whistle match." }]);
});

test("photo match parsing rejects malformed model output", () => {
  assert.throws(() => parsePhotoMatchKeys("not json", candidates));
  assert.throws(() => parsePhotoMatchKeys(JSON.stringify({ matches: "none" }), candidates));
});

test("photo identification preserves a short search description for unmatched items", () => {
  const parsed = parsePhotoIdentification(JSON.stringify({
    matches: [],
    visualDescription: "  Purple   Figment holiday bucket ",
    searchQuery: "Figment holiday popcorn bucket",
  }), candidates);
  assert.deepEqual(parsed, {
    matches: [],
    visualDescription: "Purple Figment holiday bucket",
    searchQuery: "Figment holiday popcorn bucket",
  });
});

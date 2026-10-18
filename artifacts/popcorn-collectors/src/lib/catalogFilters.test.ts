import assert from "node:assert/strict";
import { test } from "node:test";
import type { Bucket } from "@workspace/api-client-react";
import { catalogOptions, matchesCatalog, type CatalogFilters } from "./catalogFilters";

const bucket: Bucket = {
  id: "24", name: "Haunted Mansion Hatbox Ghost Mickey", year: 2014,
  releaseDate: "2014-09-01", destination: "Disneyland Resort", park: "Disneyland Park",
  notes: "", datePrecision: "day", verification: null, characters: [], seasons: [],
  festivals: [], owned: false, imageUrl: null, isNew: false,
  releases: [
    { id: "24", name: "Haunted Mansion Hatbox Ghost Mickey", year: 2014, releaseDate: "2014-09-01", destination: "Disneyland Resort", park: "Disneyland Park", notes: "", datePrecision: "day", verification: null, characters: [], seasons: [], festivals: [], owned: false, imageUrl: null },
    { id: "28", name: "Haunted Mansion Hatbox Ghost Mickey", year: 2014, releaseDate: "2014-10-27", destination: "Walt Disney World", park: "Magic Kingdom", notes: "", datePrecision: "day", verification: null, characters: [], seasons: [], festivals: [], owned: false, imageUrl: null },
  ],
};
const filters: CatalogFilters = { year: "", destination: "", park: "", character: "", season: "", festival: "" };

test("a grouped design remains searchable by its secondary park", () => {
  assert.equal(matchesCatalog(bucket, "Magic Kingdom", filters), true);
  assert.equal(matchesCatalog(bucket, "Hatbox", { ...filters, destination: "Walt Disney World" }), true);
  assert.equal(matchesCatalog(bucket, "", { ...filters, year: "2014", park: "Magic Kingdom" }), true);
});

test("filter choices include every release, not only the primary release", () => {
  assert.deepEqual(catalogOptions([bucket], "destination"), ["Disneyland Resort", "Walt Disney World"]);
  assert.deepEqual(catalogOptions([bucket], "park"), ["Disneyland Park", "Magic Kingdom"]);
});

test("multiple release filters must describe the same actual release", () => {
  assert.equal(matchesCatalog(bucket, "", { ...filters, destination: "Disneyland Resort", park: "Magic Kingdom" }), false);
});

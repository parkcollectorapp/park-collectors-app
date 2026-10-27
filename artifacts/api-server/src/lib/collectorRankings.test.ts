import assert from "node:assert/strict";
import { test } from "node:test";
import { collectorRankings } from "./collectorRankings";
import { catalogDesigns, type CatalogRecord } from "./catalogDesigns";

const member = (id: string, ownedCount: number, shareCollection = true) => ({
  id, name: id, ownedCount, shareCollection, freeYearMember: false,
});

test("rankings use the catalog's grouped designs for totals and percentages, not release rows", () => {
  const records: CatalogRecord[] = Array.from({ length: 347 }, (_, i) => ({
    id: String(i + 1000), name: `Bucket ${i}`, year: 2025,
    destination: "Test resort", park: "Test park", releaseDate: "2025-01-01",
    characters: [], seasons: [], festivals: [],
    datePrecision: "day", notes: "", verification: null, owned: false, imageUrl: null,
  }));
  const designs = catalogDesigns(records.slice(254).flatMap((record, i) => [
    { releaseId: records[i].id, canonicalId: records[i].id },
    { releaseId: record.id, canonicalId: records[i].id },
  ]));
  const catalogTotal = designs.groupCatalogRecords(records).length;
  assert.equal(catalogTotal, 254);
  const states = [
    { bucketId: records[0].id, owned: true, wishlisted: false },
    { bucketId: records[254].id, owned: true, wishlisted: false },
  ];
  assert.equal(designs.selectedDesignIds(states, "owned").size, 1);
  const rankings = collectorRankings([member("self", 127)], "self", catalogTotal);
  assert.equal(rankings.catalogTotal, 254);
  assert.equal(rankings.yourRank.percentage, 50);
});

test("rankings only expose opted-in members and private self; ties share rank", () => {
  const data = collectorRankings([
    member("private-other", 362, false), member("self", 100, false),
    member("leader", 200), member("tie", 200), member("third", 50),
  ], "self", 362);
  assert.deepEqual(data.entries.map(row => [row.id, row.rank]), [["leader", 1], ["tie", 1], ["third", 3]]);
  assert.equal(data.yourRank.rank, 3);
  assert.equal(data.yourRank.percentage, 27.6);
  assert.ok(!JSON.stringify(data).includes("private-other"));
  assert.ok(!data.entries.some(row => row.id === "self"));
});

test("own rank is retained beyond the top 50 and no one else sharing is a valid empty state", () => {
  const data = collectorRankings([...Array.from({ length: 55 }, (_, i) => member(`collector-${i}`, 100 + i)), member("self", 2)], "self", 362);
  assert.equal(data.entries.length, 50);
  assert.equal(data.yourRank.rank, 56);
  const empty = collectorRankings([member("self", 0, false)], "self", 362);
  assert.deepEqual(empty.entries, []);
  assert.equal(empty.yourRank.rank, 1);
  assert.equal(empty.yourRank.percentage, 0);
});

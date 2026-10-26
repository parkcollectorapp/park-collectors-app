import assert from "node:assert/strict";
import { test } from "node:test";
import { collectorRankings } from "./collectorRankings";

const member = (id: string, ownedCount: number, shareCollection = true) => ({
  id, name: id, ownedCount, shareCollection, foundingMember: false,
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

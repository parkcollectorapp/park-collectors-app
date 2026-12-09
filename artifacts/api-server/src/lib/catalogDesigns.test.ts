import assert from "node:assert/strict";
import { test } from "node:test";
import { catalogDesigns, type CatalogRecord } from "./catalogDesigns";
import catalog from "./catalogData";
import { bdxDroidStory } from "../data/bdxDroidStory";
test("red Christmas truck retains its 2025 identity and adds the Animal Kingdom 2026 re-release", () => {
  const truckDesign = catalogDesigns([
    { releaseId: "310", canonicalId: "310" }, { releaseId: "314", canonicalId: "310" },
  ]);
  const trucks = catalog.filter(row => row.id === "310" || row.id === "314") as CatalogRecord[];
  const [design] = truckDesign.groupCatalogRecords(trucks, "2026-11-12");
  assert.equal(design.id, "310");
  assert.equal(design.year, 2025);
  assert.equal(design.releases.length, 3);
  assert.deepEqual(design.releases.map(row => row.year), [2025, 2025, 2026]);
  const [release] = truckDesign.upcomingDesigns(trucks, "2026-11-12");
  assert.equal(release.id, "310");
  assert.equal(release.year, 2026);
  assert.equal(release.park, "Disney's Animal Kingdom");
  assert.equal(release.releaseDate, null);
  assert.match(release.datePrecision, /Available \(reported 2026-11/);
  assert.equal(truckDesign.upcomingDesigns(trucks, "2026-12-01").length, 0);
});

const { canonicalDesignId, groupCatalogRecords, selectedDesignIds, upcomingDesigns } = catalogDesigns([
  { releaseId: "24", canonicalId: "24" }, { releaseId: "28", canonicalId: "24" },
]);

test("worldwide Universal additions have unique IDs, park coverage, and photos", () => {
  const universal = catalog.filter((row) => row.id.startsWith("universal-"));
  assert.equal(universal.length, 67);
  assert.ok(universal.every((row) => row.imageUrl));
  assert.deepEqual(
    [...new Set(universal.flatMap((row) => [
      row.destination,
      ...(row.releaseHistory ?? []).map((release) => release.destination),
    ]))].sort(),
    [
      "Universal Beijing Resort",
      "Universal Orlando Resort",
      "Universal Studios Hollywood",
      "Universal Studios Japan",
      "Universal Studios Singapore",
    ],
  );
});

test("Vampire Mickey catalog groups show distinct 2015–2016, 2024, and 2026 designs", () => {
  const membership = [
    { releaseId: "38", canonicalId: "38" },
    { releaseId: "50", canonicalId: "38" },
    { releaseId: "51", canonicalId: "38" },
    { releaseId: "vampire-mickey-pumpkin-2024-disneyland", canonicalId: "vampire-mickey-pumpkin-2024-disneyland" },
    { releaseId: "vampire-mickey-pumpkin-2024-wdw", canonicalId: "vampire-mickey-pumpkin-2024-disneyland" },
    { releaseId: "352", canonicalId: "352" },
    { releaseId: "354", canonicalId: "352" },
  ];
  const ids = new Set(membership.map(({ releaseId }) => releaseId));
  const designs = catalogDesigns(membership).groupCatalogRecords(
    catalog.filter((row) => ids.has(row.id)) as CatalogRecord[],
  );

  assert.equal(designs.length, 3);
  const early = designs.find((design) => design.id === "38");
  const middle = designs.find((design) => design.id === "vampire-mickey-pumpkin-2024-disneyland");
  const latest = designs.find((design) => design.id === "352");
  assert.deepEqual(early?.releases.map(({ year }) => year), [2015, 2016, 2016]);
  assert.equal(early?.imageUrl, "/api/storage/public-objects/bucket-photos/vampire-mickey-2015-2016-owner-corrected.jpg");
  assert.deepEqual(middle?.releases.map(({ destination }) => destination).sort(), ["Disneyland Resort", "Walt Disney World"]);
  assert.ok(middle?.releases.every((release) => release.year === 2024 && release.releaseDate === null));
  assert.ok(middle?.notes.includes("illuminated orange pumpkin"));
  assert.equal(middle?.imageUrl, "/api/storage/public-objects/bucket-photos/vampire-mickey-2024-owner-provided.jpg");
  assert.deepEqual(latest?.releases.map(({ year }) => year), [2026, 2026]);
});

test("verified Dollywood and SeaWorld premium buckets have photos, sources, and park identities", () => {
  const ids = [
    "us-dollywood-nightflight-bioluminator-bucket-2026",
    "us-seaworld-orlando-electric-ocean-light-up-bucket-2019",
    "us-seaworld-orlando-elmo-sandcastle-bucket-2023",
    "us-seaworld-60th-anniversary-orca-light-up-bucket-2024",
    "us-seaworld-oscar-halloween-bucket-2024",
    "us-seaworld-san-diego-elmo-christmas-tree-bucket-2024",
    "us-seaworld-san-antonio-123-sesame-street-bucket-2024",
  ];
  const additions = catalog.filter((row) => ids.includes(row.id));
  assert.equal(additions.length, ids.length);
  assert.equal(new Set(additions.map((row) => row.id)).size, ids.length);
  assert.ok(additions.every((row) =>
    row.imageUrl?.startsWith("https://") &&
    row.notes.includes("https://") &&
    row.releaseHistory?.some((release) => release.id === row.id),
  ));
  assert.ok(additions.every((row) => row.destination.includes("Dollywood") || row.destination.includes("SeaWorld")));
  const multiPark = additions.find((row) => row.id === "us-seaworld-oscar-halloween-bucket-2024");
  assert.equal(multiPark?.park, "SeaWorld Orlando / SeaWorld San Antonio / SeaWorld San Diego");
});

function record(id: string, overrides: Partial<CatalogRecord> = {}): CatalogRecord {
  return {
    id, name: "Owner-supplied test record", year: 2014, releaseDate: "2014-09-01",
    destination: "Disneyland Resort", park: "Disneyland Park", notes: "",
    datePrecision: "day", verification: null, characters: [], seasons: [],
    festivals: [], imageUrl: null, owned: false, ...overrides,
  };
}

test("the grouped BDX Droid design uses its Walt Disney World collector story", () => {
  const design = catalogDesigns([
    { releaseId: "336", canonicalId: "336" },
    { releaseId: "337", canonicalId: "336" },
  ]);
  const [bdx] = design.groupCatalogRecords([
    record("336", { name: "BDX Droid", releaseDate: "2026-05-21" }),
    record("337", { name: "BDX Droid", destination: "Walt Disney World", releaseDate: "2026-05-22", behindBucketStory: bdxDroidStory }),
  ]);
  assert.equal(bdx.id, "336");
  assert.deepEqual(bdx.releases.map((release) => release.releaseDate), ["2026-05-21", "2026-05-22"]);
  assert.equal(bdx.behindBucketStory, bdxDroidStory);
});

test("only explicitly confirmed designs combine; equal names do not", () => {
  const rows = [record("24"), record("28"), record("1"), record("2")];
  assert.equal(groupCatalogRecords(rows).length, 3);
  assert.equal(canonicalDesignId("28"), "24");
  assert.equal(canonicalDesignId("2"), "2");
});

test("preserves both full release records and does not mutate input", () => {
  const rows = [
    record("28", { destination: "Walt Disney World", park: "Magic Kingdom", releaseDate: "2014-10-27", notes: "Florida notes", owned: true }),
    record("24", { imageUrl: "/owner-photo.jpg", characters: ["Hatbox Ghost"] }),
  ];
  const original = structuredClone(rows);
  const [design] = groupCatalogRecords(rows);
  assert.equal(design.id, "24");
  assert.equal(design.releases.length, 2);
  assert.equal(design.releases[1].park, "Magic Kingdom");
  assert.equal(design.releases[1].releaseDate, "2014-10-27");
  assert.equal(design.releases[1].notes, "Florida notes");
  assert.equal(design.imageUrl, "/owner-photo.jpg");
  assert.equal(design.owned, true);
  assert.deepEqual(rows, original);
});

test("confirmed 2010-2011 Mickey Snowman re-releases appear as one design with every park release", () => {
  const snowmen = catalogDesigns([
    { releaseId: "4", canonicalId: "4" },
    { releaseId: "7", canonicalId: "4" },
    { releaseId: "8", canonicalId: "4" },
  ]);
  const rows = [
    record("4", { name: "Mickey Snowman", year: 2010, releaseDate: "2010-11-01", destination: "Walt Disney World", park: "Magic Kingdom / resort-wide" }),
    record("7", { name: "Mickey Snowman", year: 2011, releaseDate: "2011-11-01", destination: "Disneyland Resort", park: "Disneyland Park" }),
    record("8", { name: "Mickey Snowman", year: 2011, releaseDate: "2011-12-22", destination: "Walt Disney World", park: "Magic Kingdom" }),
    record("9", { name: "Unrelated design", year: 2011 }),
  ];
  const designs = snowmen.groupCatalogRecords(rows);
  assert.equal(designs.length, 2);
  const [snowman] = designs.filter((design) => design.id === "4");
  assert.equal(snowman.releases.length, 3);
  assert.deepEqual(snowman.releases.map(({ year, park }) => [year, park]), [
    [2010, "Magic Kingdom / resort-wide"],
    [2011, "Disneyland Park"],
    [2011, "Magic Kingdom"],
  ]);
  assert.equal(snowman.releases.filter((release) => release.year === 2011).length, 2);
});

test("retains photo and stable canonical link when only the second release exists", () => {
  const [design] = groupCatalogRecords([record("28", { imageUrl: "/correct-photo.jpg" })]);
  assert.equal(design.id, "24");
  assert.equal(design.imageUrl, "/correct-photo.jpg");
  assert.equal(design.releases[0].id, "28");
});

test("legacy collections and wishlists use union semantics, not the primary row only", () => {
  const states = [
    { bucketId: "24", owned: false, wishlisted: true },
    { bucketId: "28", owned: true, wishlisted: false },
  ];
  assert.deepEqual([...selectedDesignIds(states, "owned")], ["24"]);
  assert.deepEqual([...selectedDesignIds(states, "wishlisted")], ["24"]);
  states[0].owned = true;
  states[1].wishlisted = true;
  assert.equal(selectedDesignIds(states, "owned").size, 1);
  assert.equal(selectedDesignIds(states, "wishlisted").size, 1);
});

test("upcoming feed counts a design once and displays its next release, not its old release", () => {
  const rows = [
    record("24"),
    record("28", { releaseDate: "2026-11-01", year: 2026, destination: "Walt Disney World", park: "Magic Kingdom" }),
  ];
  const [design] = upcomingDesigns(rows, "2026-10-17");
  assert.equal(design.releaseDate, "2026-11-01");
  assert.equal(design.park, "Magic Kingdom");
  assert.equal(design.releases.length, 2);
  assert.equal(upcomingDesigns(rows, "2026-11-01").length, 1);
  assert.equal(upcomingDesigns(rows, "2026-11-30").length, 1);
  assert.equal(upcomingDesigns(rows, "2026-12-01").length, 0);
  assert.equal(upcomingDesigns(rows, "2027-01-01").length, 0);
});

test("announced TBA designs appear once after dated releases without fabricating a date", () => {
  const rows = [
    record("367", { name: "Mickey Train Light-Up", year: 2026, releaseDate: null, datePrecision: "Announced (date TBA)" }),
    record("368", { name: "Toy Story Gingerbread House", year: 2026, releaseDate: null, datePrecision: "Announced (date TBA)" }),
    record("future", { releaseDate: "2026-11-13" }),
    record("old", { releaseDate: "2025-11-13" }),
    record("unknown", { releaseDate: null, datePrecision: "Unknown" }),
  ];
  const feed = upcomingDesigns(rows, "2026-11-02");
  assert.deepEqual(feed.map(row => row.id), ["future", "367", "368"]);
  assert.equal(feed[1].releaseDate, null);
  assert.equal(feed[2].releaseDate, null);
});

test("persisted arbitrary memberships, not registry entries or equal names, define designs", () => {
  const empty = catalogDesigns([]);
  assert.equal(empty.groupCatalogRecords([record("24"), record("28")]).length, 2);
  const saved = catalogDesigns([
    { releaseId: "a", canonicalId: "b" },
    { releaseId: "b", canonicalId: "b" },
    { releaseId: "c", canonicalId: "b" },
  ]);
  assert.equal(saved.canonicalDesignId("a"), "b");
  assert.deepEqual([...saved.designReleaseIds("c")].sort(), ["a", "b", "c"]);
  assert.equal(saved.groupCatalogRecords([record("a"), record("b"), record("c"), record("d")]).length, 2);
  assert.equal(saved.canonicalDesignId("d"), "d");
});

test("fresh snapshots reflect a second combination without mutating previous readers", () => {
  const before = catalogDesigns([
    { releaseId: "a", canonicalId: "a" }, { releaseId: "b", canonicalId: "a" },
  ]);
  const after = catalogDesigns(["a", "b", "c"].map((releaseId) => ({ releaseId, canonicalId: "c" })));
  assert.equal(before.canonicalDesignId("b"), "a");
  assert.equal(after.canonicalDesignId("a"), "c");
  assert.equal(after.canonicalDesignId("b"), "c");
  assert.deepEqual([...after.selectedDesignIds([
    { bucketId: "a", owned: true, wishlisted: false },
    { bucketId: "b", owned: false, wishlisted: true },
    { bucketId: "c", owned: true, wishlisted: true },
  ], "owned")], ["c"]);
});

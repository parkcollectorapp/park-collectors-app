import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";
import { and, eq, inArray } from "drizzle-orm";
import { db, pool, bucketsTable, bucketStatesTable, collectorProfilesTable, listingsTable, catalogDesignMembersTable, catalogDesignHistoryTable } from "@workspace/db";
import { combineDesignsInTransaction, DesignCombinationError, loadCatalogDesigns, OWNER_CONFIRMED_CROSS_NAME_GROUP, seedExactNameDesignGroupsInTransaction, seedOwnerConfirmedCrossNameGroupsInTransaction } from "./catalogDesignStore";
import { updateDesignStateInTransaction } from "./catalogStateStore";
import { CombineCatalogDesignsBody } from "@workspace/api-zod";

after(async () => { await pool.end(); });

test("owner-confirmed Mr. Toad combines both park releases without changing member selections or listings", async () => {
  const rollback = new Error("Mr. Toad rollback");
  const ids = ["176", "205"];
  try {
    await db.transaction(async tx => {
      const records = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      assert.equal(records.length, 2);
      const states = await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids));
      const listings = await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids));
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.delete(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "176"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const resolver = await loadCatalogDesigns(tx);
      const grouped = resolver.groupCatalogRecords(records);
      assert.equal(grouped.length, 1);
      assert.equal(grouped[0].id, "176");
      assert.equal(grouped[0].name, "Mr. Toad's Wild Ride");
      assert.deepEqual(grouped[0].releases.map(release => release.id), ids);
      assert.deepEqual(grouped[0].releases.map(release => release.year), [2022, 2023]);
      assert.deepEqual(grouped[0].releases.map(release => release.destination), ["Walt Disney World", "Disneyland Resort"]);
      for (const field of ["owned", "wishlisted"] as const) {
        const bothSelected = ids.map(bucketId => ({ bucketId, owned: true, wishlisted: true }));
        assert.deepEqual([...resolver.selectedDesignIds(bothSelected, field)], ["176"]);
        assert.deepEqual([...resolver.selectedDesignIds([bothSelected[1]], field)], ["176"]);
      }
      assert.equal(resolver.canonicalDesignId("205"), "176");
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), records);
      assert.deepEqual(await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids)), states);
      assert.deepEqual(await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids)), listings);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const history = await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "176"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      assert.equal(history.length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

test("owner-confirmed Millennium Falcon combines four releases and preserves member records", async () => {
  const rollback = new Error("Millennium Falcon rollback");
  const ids = ["94", "117", "136", "234"];
  try {
    await db.transaction(async tx => {
      const before = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      assert.equal(before.length, 4);
      const states = await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids));
      const listings = await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids));
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.delete(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "94"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const resolver = await loadCatalogDesigns(tx);
      const grouped = resolver.groupCatalogRecords(before);
      assert.equal(grouped.length, 1);
      assert.equal(grouped[0].id, "94");
      assert.deepEqual(grouped[0].releases.map(r => r.id), ids);
      assert.deepEqual(grouped[0].releases.map(r => r.year), [2019, 2020, 2021, 2024]);
      assert.deepEqual(grouped[0].releases.map(r => r.park), [
        "Disneyland Park", "Disney's Hollywood Studios", "Disney's Hollywood Studios", "Disneyland Park",
      ]);
      assert.equal(resolver.selectedDesignIds(ids.map(bucketId => ({
        bucketId, owned: true, wishlisted: true,
      })), "owned").size, 1);
      assert.equal(resolver.selectedDesignIds([
        { bucketId: "234", owned: false, wishlisted: true },
      ], "wishlisted").has("94"), true);
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), before);
      assert.deepEqual(await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids)), states);
      assert.deepEqual(await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids)), listings);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      assert.equal((await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "94"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ))).length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

test("owner-confirmed Classic and Arendelle Mickey Balloon preserves both releases and member records", async () => {
  const rollback = new Error("Classic Mickey Balloon rollback");
  const ids = ["85", "109"];
  try {
    await db.transaction(async tx => {
      const before = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      assert.equal(before.length, 2);
      const states = await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids));
      const listings = await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids));
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.delete(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "85"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const resolver = await loadCatalogDesigns(tx);
      const grouped = resolver.groupCatalogRecords(before);
      assert.equal(grouped.length, 1);
      assert.equal(grouped[0].id, "85");
      assert.equal(grouped[0].name, "Classic Mickey Balloon");
      assert.deepEqual(grouped[0].releases.map(r => r.id), ["85", "109"]);
      assert.deepEqual(grouped[0].releases.map(r => r.year), [2019, 2019]);
      assert.equal(grouped[0].releases[1].notes, "Frozen II release");
      assert.equal(resolver.selectedDesignIds(ids.map(bucketId => ({
        bucketId, owned: true, wishlisted: true,
      })), "owned").size, 1);
      assert.equal(resolver.selectedDesignIds([
        { bucketId: "109", owned: false, wishlisted: true },
      ], "wishlisted").has("85"), true);
      assert.notEqual(resolver.canonicalDesignId("88"), "85");
      assert.notEqual(resolver.canonicalDesignId("172"), "85");
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), before);
      assert.deepEqual(await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids)), states);
      assert.deepEqual(await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids)), listings);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      assert.equal((await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "85"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ))).length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

test("owner-confirmed Santa Mickey combines four releases without changing member data or Christmas Tree design", async () => {
  const rollback = new Error("Santa Mickey rollback");
  const ids = ["12", "19", "21", "135"];
  try {
    await db.transaction(async tx => {
      const before = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      assert.equal(before.length, 4);
      const states = await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids));
      const listings = await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids));
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.delete(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "12"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const resolver = await loadCatalogDesigns(tx);
      const grouped = resolver.groupCatalogRecords(before);
      assert.equal(grouped.length, 1);
      assert.equal(grouped[0].id, "12");
      assert.deepEqual(grouped[0].releases.map(r => r.year), [2012, 2013, 2013, 2020]);
      assert.deepEqual(grouped[0].releases.map(r => r.id), ["12", "19", "21", "135"]);
      assert.equal(resolver.selectedDesignIds(ids.map(bucketId => ({
        bucketId, owned: true, wishlisted: true,
      })), "owned").size, 1);
      assert.equal(resolver.selectedDesignIds([
        { bucketId: "19", owned: false, wishlisted: true },
      ], "wishlisted").has("12"), true);
      assert.notEqual(resolver.canonicalDesignId("175"), "12");
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), before);
      assert.deepEqual(await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids)), states);
      assert.deepEqual(await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids)), listings);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      assert.equal((await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "12"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ))).length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

test("owner-confirmed Cinderella Carriage design preserves releases and member records", async () => {
  const rollback = new Error("Cinderella Carriage rollback");
  const ids = ["53", "338"];
  try {
    await db.transaction(async tx => {
      const before = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      assert.equal(before.length, 2);
      const states = await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids));
      const listings = await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids));
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.delete(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "53"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const resolver = await loadCatalogDesigns(tx);
      const grouped = resolver.groupCatalogRecords(before);
      assert.equal(grouped.length, 1);
      assert.equal(grouped[0].id, "53");
      assert.deepEqual(grouped[0].releases.map(r => r.year), [2017, 2026]);
      assert.deepEqual(grouped[0].releases.map(r => r.destination), ["Tokyo Disney Resort", "Disneyland Paris"]);
      assert.equal(resolver.selectedDesignIds([
        { bucketId: "53", owned: true, wishlisted: false },
        { bucketId: "338", owned: true, wishlisted: true },
      ], "owned").size, 1);
      assert.equal(resolver.selectedDesignIds([
        { bucketId: "338", owned: false, wishlisted: true },
      ], "wishlisted").has("53"), true);
      assert.notEqual(resolver.canonicalDesignId("200"), "53");
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), before);
      assert.deepEqual(await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids)), states);
      assert.deepEqual(await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids)), listings);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      assert.equal((await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "53"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ))).length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

test("owner-confirmed Beauty and the Beast design preserves both releases and member records", async () => {
  const rollback = new Error("Beauty and the Beast rollback");
  const ids = ["131", "357"];
  try {
    await db.transaction(async tx => {
      const before = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      assert.equal(before.length, 2);
      const states = await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids));
      const listings = await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids));
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.delete(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "131"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const resolver = await loadCatalogDesigns(tx);
      const grouped = resolver.groupCatalogRecords(before);
      assert.equal(grouped.length, 1);
      assert.equal(grouped[0].id, "131");
      assert.deepEqual(grouped[0].releases.map(r => r.year), [2020, 2026]);
      assert.deepEqual(grouped[0].releases.map(r => r.park), ["Tokyo Disneyland", "Tokyo Disneyland / Tokyo DisneySea"]);
      assert.equal(resolver.selectedDesignIds([
        { bucketId: "131", owned: true, wishlisted: false },
        { bucketId: "357", owned: true, wishlisted: true },
      ], "owned").size, 1);
      assert.equal(resolver.selectedDesignIds([
        { bucketId: "357", owned: false, wishlisted: true },
      ], "wishlisted").has("131"), true);
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), before);
      assert.deepEqual(await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids)), states);
      assert.deepEqual(await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids)), listings);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      assert.equal((await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "131"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ))).length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

test("owner-confirmed Santa Alien design combines both releases without changing catalog or member data", async () => {
  const rollback = new Error("Santa Alien rollback");
  const ids = ["20", "83"];
  try {
    await db.transaction(async tx => {
      const before = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      assert.equal(before.length, 2);
      const states = await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids));
      const listings = await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids));
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.delete(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "20"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const resolver = await loadCatalogDesigns(tx);
      const grouped = resolver.groupCatalogRecords(before);
      assert.equal(grouped.length, 1);
      assert.equal(grouped[0].id, "20");
      assert.deepEqual(grouped[0].releases.map(r => r.year), [2013, 2018]);
      assert.deepEqual(grouped[0].releases.map(r => r.park), ["Disneyland Park", "Disney's Hollywood Studios"]);
      assert.equal(resolver.selectedDesignIds([
        { bucketId: "20", owned: true, wishlisted: false },
        { bucketId: "83", owned: true, wishlisted: true },
      ], "owned").size, 1);
      assert.equal(resolver.selectedDesignIds([
        { bucketId: "83", owned: false, wishlisted: true },
      ], "wishlisted").has("20"), true);
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), before);
      assert.deepEqual(await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids)), states);
      assert.deepEqual(await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids)), listings);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      assert.equal((await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "20"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ))).length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

test("Cinderella Coach and Disney100 Coach share one listing with all six releases and owner guide data preserved", async () => {
  const rollback = new Error("Cinderella grouping test rollback");
  const ids = ["32", "33", "49", "54", "190", "200"];
  try {
    await db.transaction(async tx => {
      const before = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      assert.equal(before.length, 6);
      const statesBefore = await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids));
      const listingsBefore = await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids));
      const otherBefore = await tx.select().from(catalogDesignMembersTable)
        .where(inArray(catalogDesignMembersTable.releaseId, ["53", "338"]));
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.delete(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "200"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const resolver = await loadCatalogDesigns(tx);
      const designs = resolver.groupCatalogRecords(before);
      assert.equal(designs.length, 1);
      assert.equal(designs[0].id, "200");
      assert.equal(designs[0].name, "Disney100 Cinderella Coach Premium");
      assert.deepEqual(new Set(designs[0].releases.map(release => release.id)), new Set(ids));
      assert.deepEqual(designs[0].releases.map(release => release.year), [2015, 2015, 2016, 2017, 2023, 2023]);
      assert.equal(designs[0].originalPrice, before.find(record => record.id === "200")!.originalPrice);
      assert.equal(designs[0].imageUrl, before.find(record => record.id === "200")!.imageUrl);
      const selections = ids.map(bucketId => ({ bucketId, owned: true, wishlisted: true }));
      assert.deepEqual([...resolver.selectedDesignIds(selections, "owned")], ["200"]);
      assert.deepEqual([...resolver.selectedDesignIds(selections, "wishlisted")], ["200"]);
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), before);
      assert.deepEqual(await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids)), statesBefore);
      assert.deepEqual(await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids)), listingsBefore);
      assert.deepEqual(await tx.select().from(catalogDesignMembersTable)
        .where(inArray(catalogDesignMembersTable.releaseId, ["53", "338"])), otherBefore);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      assert.equal((await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "200"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ))).length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

test("Dumbo and Flying Dumbo share one design with all releases and selections preserved", async () => {
  const rollback = new Error("Dumbo test rollback");
  const ids = ["13", "14", "69"];
  try {
    await db.transaction(async tx => {
      const before = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      assert.equal(before.length, 3);
      const timothyBefore = await tx.select().from(catalogDesignMembersTable)
        .where(eq(catalogDesignMembersTable.releaseId, "44"));
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.delete(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "13"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const resolver = await loadCatalogDesigns(tx);
      const designs = resolver.groupCatalogRecords(before);
      assert.equal(designs.length, 1);
      assert.equal(designs[0].id, "13");
      assert.equal(designs[0].name, "Flying Dumbo");
      assert.deepEqual(new Set(designs[0].releases.map(release => release.id)), new Set(ids));
      assert.deepEqual(designs[0].releases.map(release => release.releaseDate),
        ["2013-03-01", "2013-03-26", "2018-04-01"]);
      const selections = ids.map(bucketId => ({ bucketId, owned: true, wishlisted: true }));
      assert.deepEqual([...resolver.selectedDesignIds(selections, "owned")], ["13"]);
      assert.deepEqual([...resolver.selectedDesignIds(selections, "wishlisted")], ["13"]);
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), before);
      assert.deepEqual(await tx.select().from(catalogDesignMembersTable)
        .where(eq(catalogDesignMembersTable.releaseId, "44")), timothyBefore);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      assert.equal((await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "13"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ))).length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

test("Food and Wine Perfect Picnic Basket is a release of the same picnic basket", async () => {
  const rollback = new Error("Picnic basket test rollback");
  const ids = ["192", "201", "207"];
  try {
    await db.transaction(async tx => {
      const before = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      assert.equal(before.length, 3);
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.delete(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "192"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const resolver = await loadCatalogDesigns(tx);
      const designs = resolver.groupCatalogRecords(before);
      assert.equal(designs.length, 1);
      assert.equal(designs[0].id, "192");
      assert.equal(designs[0].name, "Perfect Picnic Basket");
      assert.deepEqual(designs[0].releases.map(release => release.releaseDate), ["2023-03-19", "2023-05-15", "2023-06-30"]);
      assert.ok(designs[0].festivals.includes("EPCOT Food & Wine"));
      assert.deepEqual(new Set(designs[0].releases.map(release => release.id)), new Set(ids));
      const selections = ids.map(bucketId => ({ bucketId, owned: true, wishlisted: true }));
      assert.deepEqual([...resolver.selectedDesignIds(selections, "owned")], ["192"]);
      assert.deepEqual([...resolver.selectedDesignIds(selections, "wishlisted")], ["192"]);
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), before);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      assert.equal((await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "192"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ))).length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

test("Paris and 2023 Pride Mickey join Rainbow Pride balloon with three releases preserved", async () => {
  const rollback = new Error("Pride balloon test rollback");
  const ids = ["172", "202", "204"];
  try {
    await db.transaction(async tx => {
      const before = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      assert.equal(before.length, 3);
      const handsBefore = await tx.select().from(catalogDesignMembersTable).where(eq(catalogDesignMembersTable.releaseId, "287"));
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.delete(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "172"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const resolver = await loadCatalogDesigns(tx);
      const designs = resolver.groupCatalogRecords(before);
      assert.equal(designs.length, 1);
      assert.equal(designs[0].id, "172");
      assert.equal(designs[0].name, "Rainbow Disney Pride Mickey Balloon");
      assert.deepEqual(designs[0].releases.map(release => release.releaseDate), ["2022-09-19", "2023-06-01", "2023-06-17"]);
      assert.deepEqual(new Set(designs[0].releases.map(release => release.id)), new Set(ids));
      const selections = ids.map(bucketId => ({ bucketId, owned: true, wishlisted: true }));
      assert.deepEqual([...resolver.selectedDesignIds(selections, "owned")], ["172"]);
      assert.deepEqual([...resolver.selectedDesignIds(selections, "wishlisted")], ["172"]);
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), before);
      assert.deepEqual(await tx.select().from(catalogDesignMembersTable).where(eq(catalogDesignMembersTable.releaseId, "287")), handsBefore);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      assert.equal((await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "172"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ))).length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

test("Professor Phineas and Phineas Hitchhiking Ghost share one design and both releases", async () => {
  const rollback = new Error("Phineas test rollback");
  const ids = ["95", "100"];
  try {
    await db.transaction(async tx => {
      const before = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      assert.equal(before.length, 2);
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.delete(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "95"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const resolver = await loadCatalogDesigns(tx);
      const designs = resolver.groupCatalogRecords(before);
      assert.equal(designs.length, 1);
      assert.equal(designs[0].id, "95");
      assert.equal(designs[0].name, "Professor Phineas Plump");
      assert.deepEqual(designs[0].releases.map(release => release.releaseDate), ["2019-08-01", "2019-08-16"]);
      assert.deepEqual(new Set(designs[0].releases.map(release => release.id)), new Set(ids));
      const selections = ids.map(bucketId => ({ bucketId, owned: true, wishlisted: true }));
      assert.deepEqual([...resolver.selectedDesignIds(selections, "owned")], ["95"]);
      assert.deepEqual([...resolver.selectedDesignIds(selections, "wishlisted")], ["95"]);
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), before);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      assert.equal((await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "95"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ))).length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

test("Sulley Pixar Fest joins Sulley releases without changing Santa Sulley", async () => {
  const rollback = new Error("Sulley test rollback");
  const ids = ["73", "84", "86"];
  const santaIds = ["257", "260", "312", "318"];
  try {
    await db.transaction(async tx => {
      const before = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      const santaBefore = await tx.select().from(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, santaIds));
      assert.equal(before.length, 3);
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.delete(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "73"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const resolver = await loadCatalogDesigns(tx);
      const designs = resolver.groupCatalogRecords(before);
      assert.equal(designs.length, 1);
      assert.equal(designs[0].id, "73");
      assert.deepEqual(designs[0].releases.map(release => release.year), [2018, 2018, 2019]);
      assert.deepEqual(new Set(designs[0].releases.map(release => release.id)), new Set(ids));
      const selections = [
        { bucketId: "84", owned: true, wishlisted: false },
        { bucketId: "86", owned: true, wishlisted: true },
      ];
      assert.deepEqual([...resolver.selectedDesignIds(selections, "owned")], ["73"]);
      assert.deepEqual([...resolver.selectedDesignIds(selections, "wishlisted")], ["73"]);
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), before);
      assert.deepEqual(await tx.select().from(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, santaIds)), santaBefore);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      assert.equal((await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "73"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ))).length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

test("Holiday Pluto and green Christmas sweater share one design with three releases", async () => {
  const rollback = new Error("Pluto test rollback");
  const ids = ["60", "81", "82"];
  try {
    await db.transaction(async tx => {
      const before = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      assert.equal(before.length, 3);
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.delete(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "60"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const resolver = await loadCatalogDesigns(tx);
      const designs = resolver.groupCatalogRecords(before);
      assert.equal(designs.length, 1);
      assert.equal(designs[0].id, "60");
      assert.equal(designs[0].name, "Holiday Pluto");
      assert.deepEqual(designs[0].releases.map(release => release.year), [2017, 2018, 2018]);
      assert.deepEqual(new Set(designs[0].releases.map(release => release.id)), new Set(ids));
      assert.equal(resolver.selectedDesignIds([
        { bucketId: "81", owned: true, wishlisted: true },
        { bucketId: "82", owned: true, wishlisted: false },
      ], "owned").size, 1);
      assert.equal(resolver.canonicalDesignId("81"), "60");
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), before);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      assert.equal((await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "60"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ))).length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

test("owner-confirmed pink balloon group excludes the red 2023 design", async () => {
  const rollback = new Error("pink balloon test rollback");
  const ids = ["88", "187", "227"];
  try {
    await db.transaction(async tx => {
      const before = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      assert.equal(before.length, 3);
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.delete(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "88"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const resolver = await loadCatalogDesigns(tx);
      const designs = resolver.groupCatalogRecords(before);
      assert.equal(designs.length, 2);
      const pink = designs.find(design => design.id === "88")!;
      const red = designs.find(design => design.id === "187")!;
      assert.deepEqual(pink.releases.map(release => release.year), [2019, 2024]);
      assert.deepEqual(red.releases.map(release => release.year), [2023]);
      assert.deepEqual(resolver.selectedDesignIds([
        { bucketId: "187", owned: true, wishlisted: false },
        { bucketId: "227", owned: true, wishlisted: true },
      ], "owned"), new Set(["187", "88"]));
      assert.equal(resolver.selectedDesignIds([
        { bucketId: "227", owned: false, wishlisted: true },
      ], "wishlisted").has("88"), true);
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), before);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      assert.equal((await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "88"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ))).length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

// These records exist only inside a rolled-back transaction. They never appear
// in the owner's catalog, trigger emails, or alter a real collector's selections.
test("database membership persists, unions selections, preserves releases/listings and clears all aliases", async () => {
  const rollback = new Error("test rollback");
  const prefix = `test-${randomUUID()}`;
  const memberId = `${prefix}-member`;
  try {
    await db.transaction(async (tx) => {
      const ids = ["a", "b", "c", "d"].map((id) => `${prefix}-${id}`);
      await tx.insert(bucketsTable).values(ids.map((id, index) => ({
        id, name: "Transaction-only test fixture", year: 2020 + index,
        destination: `Fixture destination ${index}`, park: `Fixture park ${index}`,
        notes: `Fixture notes ${index}`, imageUrl: `/fixture-${index}.jpg`,
      })));
      await tx.insert(collectorProfilesTable).values({
        id: memberId, name: "Transaction-only fixture",
        email: `${prefix}@example.invalid`, phone: "test-only",
      });
      await tx.insert(bucketStatesTable).values([
        { memberId, bucketId: ids[0], owned: true, wishlisted: false },
        { memberId, bucketId: ids[1], owned: false, wishlisted: true },
      ]);
      const [listing] = await tx.insert(listingsTable).values({
        memberId, bucketId: ids[1], type: "sale", condition: "good", price: "5",
      }).returning();
      const originalReleases = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      const originalStates = await tx.select().from(bucketStatesTable).where(eq(bucketStatesTable.memberId, memberId));
      const combined = await combineDesignsInTransaction(tx, { releaseIds: ids.slice(0, 2), canonicalId: ids[1] }, memberId);
      assert.equal(combined.id, ids[1]);
      assert.equal(combined.releases.length, 2);
      assert.equal(combined.imageUrl, "/fixture-1.jpg");
      const firstHistory = await tx.select().from(catalogDesignHistoryTable).where(eq(catalogDesignHistoryTable.confirmedBy, memberId));
      assert.equal(firstHistory.length, 1);
      assert.equal(firstHistory[0].canonicalId, ids[1]);
      assert.equal(firstHistory[0].confirmedBy, memberId);
      assert.ok(firstHistory[0].confirmedAt instanceof Date);
      assert.deepEqual(firstHistory[0].releases.map(r => [r.id, r.previousCanonicalId]), [[ids[0], ids[0]], [ids[1], ids[1]]]);
      assert.equal(firstHistory[0].releases[1].park, "Fixture park 1");
      let resolver = await loadCatalogDesigns(tx);
      assert.equal(resolver.canonicalDesignId(ids[0]), ids[1]);
      assert.deepEqual(resolver.designReleaseIds(ids[0]), ids.slice(0, 2));
      assert.equal(resolver.groupCatalogRecords(originalReleases).length, 3); // equal names never combine
      assert.equal(resolver.selectedDesignIds(originalStates, "owned").size, 1);
      assert.equal(resolver.selectedDesignIds(originalStates, "wishlisted").size, 1);
      assert.deepEqual(await tx.select().from(bucketStatesTable).where(eq(bucketStatesTable.memberId, memberId)), originalStates);
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), originalReleases);
      assert.deepEqual((await tx.select().from(listingsTable).where(eq(listingsTable.id, listing.id)))[0], listing);

      await assert.rejects(
        combineDesignsInTransaction(tx, { releaseIds: [ids[0], ids[2]], canonicalId: ids[0] }, memberId),
        (error: unknown) => error instanceof DesignCombinationError && error.status === 409,
      );
      await assert.rejects(
        combineDesignsInTransaction(tx, { releaseIds: [ids[0], `${prefix}-missing`], canonicalId: ids[0] }, memberId),
        (error: unknown) => error instanceof DesignCombinationError && error.status === 404,
      );
      await assert.rejects(
        combineDesignsInTransaction(tx, { releaseIds: ids.slice(0, 2), canonicalId: ids[3] }, memberId),
        (error: unknown) => error instanceof DesignCombinationError && error.status === 400,
      );
      assert.deepEqual(await tx.select().from(catalogDesignHistoryTable).where(eq(catalogDesignHistoryTable.confirmedBy, memberId)), firstHistory);

      // History and membership must both disappear if the transaction fails.
      const abort = new Error("simulate failed save");
      await assert.rejects(tx.transaction(async savepoint => {
        await combineDesignsInTransaction(savepoint, { releaseIds: ids.slice(0, 3), canonicalId: ids[2] }, memberId);
        throw abort;
      }), error => error === abort);
      assert.deepEqual(await tx.select().from(catalogDesignHistoryTable).where(eq(catalogDesignHistoryTable.confirmedBy, memberId)), firstHistory);
      assert.equal((await loadCatalogDesigns(tx)).canonicalDesignId(ids[0]), ids[1]);

      // Combining an existing group moves every member, including its old
      // canonical URL. Repeating the same confirmation is idempotent.
      for (let repeat = 0; repeat < 2; repeat++) {
        await combineDesignsInTransaction(tx, { releaseIds: ids.slice(0, 3), canonicalId: ids[2] }, memberId);
      }
      resolver = await loadCatalogDesigns(tx);
      for (const id of ids.slice(0, 3)) assert.equal(resolver.canonicalDesignId(id), ids[2]);
      assert.equal(resolver.groupCatalogRecords(originalReleases).length, 2);
      const membership = await tx.select().from(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      assert.equal(membership.length, 3);
      assert.ok(membership.every((row) => row.confirmedBy === memberId && row.confirmedAt instanceof Date));
      const history = (await tx.select().from(catalogDesignHistoryTable).where(eq(catalogDesignHistoryTable.confirmedBy, memberId))).sort((a, b) => a.id - b.id);
      assert.equal(history.length, 3); // each explicit confirmation, including a repeat
      assert.deepEqual(history[0], firstHistory[0]); // earlier decisions never overwritten
      assert.equal(history[1].canonicalId, ids[2]);
      assert.deepEqual(history[1].releases.map(r => [r.id, r.previousCanonicalId]), [[ids[0], ids[1]], [ids[1], ids[1]], [ids[2], ids[2]]]);
      assert.ok(history[2].releases.every(r => r.previousCanonicalId === ids[2]));
      await tx.update(bucketsTable).set({ name: "Changed after confirmation" }).where(eq(bucketsTable.id, ids[0]));
      assert.deepEqual((await tx.select().from(catalogDesignHistoryTable).where(eq(catalogDesignHistoryTable.id, history[0].id)))[0], firstHistory[0]);

      // Removing owned from an old alias clears every release while preserving
      // the independent wishlist union.
      assert.equal(await updateDesignStateInTransaction(tx, memberId, ids[0], { owned: false }), true);
      let states = await tx.select().from(bucketStatesTable).where(eq(bucketStatesTable.memberId, memberId));
      assert.equal(states.length, 3);
      assert.equal(resolver.selectedDesignIds(states, "owned").size, 0);
      assert.equal(resolver.selectedDesignIds(states, "wishlisted").size, 1);
      await updateDesignStateInTransaction(tx, memberId, ids[1], { wishlisted: false });
      states = await tx.select().from(bucketStatesTable).where(eq(bucketStatesTable.memberId, memberId));
      assert.ok(states.every((row) => !row.owned && !row.wishlisted));
      await updateDesignStateInTransaction(tx, memberId, ids[2], { owned: true, wishlisted: true });
      states = await tx.select().from(bucketStatesTable).where(eq(bucketStatesTable.memberId, memberId));
      assert.ok(states.every((row) => row.owned && row.wishlisted));
      assert.equal(resolver.selectedDesignIds(states, "owned").size, 1);
      assert.equal(resolver.selectedDesignIds(states, "wishlisted").size, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  assert.deepEqual(await db.select().from(catalogDesignHistoryTable).where(eq(catalogDesignHistoryTable.confirmedBy, memberId)), []);
});

test("API contract requires explicit identical-design confirmation", () => {
  const valid = { releaseIds: ["one", "two"], canonicalId: "one", confirmedIdentical: true };
  assert.equal(CombineCatalogDesignsBody.safeParse(valid).success, true);
  assert.equal(CombineCatalogDesignsBody.safeParse({ ...valid, confirmedIdentical: false }).success, false);
  assert.equal(CombineCatalogDesignsBody.safeParse({ releaseIds: ["one", "two"], canonicalId: "one" }).success, false);
  assert.equal(CombineCatalogDesignsBody.safeParse({ ...valid, releaseIds: ["one"] }).success, false);
});

test("owner-approved exact-name rule groups releases and preserves explicitly separated names", async () => {
  const rollback = new Error("test rollback");
  const prefix = `exact-name-${randomUUID()}`;
  const confirmation = `${prefix}-owner-rule`;
  const ids = ["older", "newer", "split-a", "split-b", "unique"].map(suffix => `${prefix}-${suffix}`);
  try {
    await db.transaction(async tx => {
      await tx.insert(bucketsTable).values([
        { id: ids[0], name: "Same exact name", year: 2020, releaseDate: "2020-01-01", destination: "Park A", park: "Area A", notes: "Original record" },
        { id: ids[1], name: "Same exact name", year: 2021, releaseDate: "2021-01-01", destination: "Park B", park: "Area B", notes: "Re-release" },
        { id: ids[2], name: "Owner-separated name", year: 2022, destination: "Park A", park: "Area A", notes: "" },
        { id: ids[3], name: "Owner-separated name", year: 2022, destination: "Park B", park: "Area B", notes: "" },
        { id: ids[4], name: "Unique exact name", year: 2023, destination: "Park A", park: "Area A", notes: "" },
      ]);
      await tx.insert(catalogDesignMembersTable).values([
        { releaseId: ids[2], canonicalId: ids[2], confirmedBy: confirmation },
        { releaseId: ids[3], canonicalId: ids[3], confirmedBy: confirmation },
      ]);

      const records = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      const result = await seedExactNameDesignGroupsInTransaction(tx, records, confirmation);
      assert.deepEqual(result, { createdGroups: 1, includedReleases: 2 });

      const resolver = await loadCatalogDesigns(tx);
      assert.equal(resolver.canonicalDesignId(ids[0]), ids[0]);
      assert.equal(resolver.canonicalDesignId(ids[1]), ids[0]);
      assert.equal(resolver.canonicalDesignId(ids[2]), ids[2]);
      assert.equal(resolver.canonicalDesignId(ids[3]), ids[3]);
      assert.equal(resolver.canonicalDesignId(ids[4]), ids[4]);

      const history = await tx.select().from(catalogDesignHistoryTable).where(eq(catalogDesignHistoryTable.confirmedBy, confirmation));
      assert.equal(history.length, 1);
      assert.equal(history[0].canonicalId, ids[0]);
      assert.deepEqual(history[0].releases.map(release => [release.id, release.previousCanonicalId]).sort(([a], [b]) => a.localeCompare(b)), [
        [ids[0], ids[0]], [ids[1], ids[1]],
      ].sort(([a], [b]) => a.localeCompare(b)));
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  assert.deepEqual(await db.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), []);
});

test("owner-confirmed cross-name groups retain release names and do not undo a later split", async () => {
  const rollback = new Error("test rollback");
  const prefix = `cross-name-${randomUUID()}`;
  const ids = [`${prefix}-original`, `${prefix}-rerelease`, `${prefix}-regional-release`];
  const initialGroup = {
    canonicalId: ids[0],
    releases: [
      { id: ids[0], name: "Original title" },
      { id: ids[1], name: "Park-specific title" },
    ],
  };
  const expandedGroup = {
    canonicalId: ids[0],
    releases: [
      ...initialGroup.releases,
      { id: ids[2], name: "Anniversary title" },
    ],
  };
  try {
    await db.transaction(async (tx) => {
      await tx.insert(bucketsTable).values([
        { id: ids[0], name: "Original title", year: 2024, releaseDate: "2024-01-01", destination: "Park A", park: "Area A", notes: "" },
        { id: ids[1], name: "Park-specific title", year: 2025, releaseDate: "2025-02-01", destination: "Park B", park: "Area B", notes: "" },
      ]);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx, [initialGroup]);

      let resolver = await loadCatalogDesigns(tx);
      assert.equal(resolver.groupCatalogRecords(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids))).length, 1);
      assert.deepEqual(resolver.designReleaseIds(ids[1]), ids.slice(0, 2));
      const history = await tx.select().from(catalogDesignHistoryTable)
        .where(and(
          eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
          eq(catalogDesignHistoryTable.canonicalId, ids[0]),
        ));
      assert.equal(history.length, 1);
      assert.deepEqual(history[0].releases.map((release) => release.name).sort(), ["Original title", "Park-specific title"]);

      await tx.insert(bucketsTable).values({
        id: ids[2], name: "Anniversary title", year: 2026, releaseDate: "2026-01-01",
        destination: "Park C", park: "Area C", notes: "",
      });
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx, [expandedGroup]);
      resolver = await loadCatalogDesigns(tx);
      assert.deepEqual([...resolver.designReleaseIds(ids[2])].sort(), [...ids].sort());
      const expandedHistory = await tx.select().from(catalogDesignHistoryTable)
        .where(and(
          eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
          eq(catalogDesignHistoryTable.canonicalId, ids[0]),
        ));
      assert.equal(expandedHistory.length, 2);
      assert.ok(expandedHistory.some((entry) => entry.releases.length === 3));

      await tx.update(catalogDesignMembersTable).set({
        canonicalId: ids[2],
        confirmedBy: `${prefix}-owner-split`,
      }).where(eq(catalogDesignMembersTable.releaseId, ids[2]));
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx, [expandedGroup]);
      resolver = await loadCatalogDesigns(tx);
      assert.equal(resolver.canonicalDesignId(ids[0]), ids[0]);
      assert.equal(resolver.canonicalDesignId(ids[1]), ids[0]);
      assert.equal(resolver.canonicalDesignId(ids[2]), ids[2]);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
  assert.deepEqual(await db.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), []);
});

test("owner-confirmed Blue and Baby Raptor Gyrosphere buckets keep both park releases together", async () => {
  const rollback = new Error("Gyrosphere release grouping rollback");
  const ids = [
    "universal-orlando-blue-gyrosphere-2024",
    "universal-japan-raptor-gyrosphere",
  ];
  try {
    await db.transaction(async (tx) => {
      const records = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      assert.equal(records.length, 2);
      const states = await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids));
      const listings = await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids));
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.delete(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, ids[0]),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));

      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const resolver = await loadCatalogDesigns(tx);
      const [design] = resolver.groupCatalogRecords(records);
      assert.equal(design.id, ids[0]);
      assert.equal(design.name, "Blue and Gyrosphere Popcorn Bucket");
      assert.deepEqual(design.releases.map((release) => release.id).sort(), [...ids].sort());
      assert.equal(
        design.releases.find((release) => release.id === ids[1])?.name,
        "Baby Raptor and Gyrosphere Popcorn Bucket",
      );
      assert.equal(resolver.canonicalDesignId(ids[1]), ids[0]);
      assert.deepEqual([...resolver.selectedDesignIds([
        { bucketId: ids[0], owned: true, wishlisted: false },
        { bucketId: ids[1], owned: false, wishlisted: true },
      ], "owned")], [ids[0]]);
      assert.deepEqual([...resolver.selectedDesignIds([
        { bucketId: ids[0], owned: true, wishlisted: false },
        { bucketId: ids[1], owned: false, wishlisted: true },
      ], "wishlisted")], [ids[0]]);
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), records);
      assert.deepEqual(await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids)), states);
      assert.deepEqual(await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids)), listings);

      const history = await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, ids[0]),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      assert.equal(history.length, 1);
      assert.deepEqual(history[0].releases.map((release) => release.name).sort(), [
        "Baby Raptor and Gyrosphere Popcorn Bucket",
        "Blue and Gyrosphere Popcorn Bucket",
      ]);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      assert.equal((await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, ids[0]),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ))).length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

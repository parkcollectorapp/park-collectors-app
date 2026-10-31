import assert from "node:assert/strict";
import { after, test } from "node:test";
import { and, eq, inArray } from "drizzle-orm";
import { db, pool, bucketsTable, bucketStatesTable, listingsTable, catalogDesignMembersTable, catalogDesignHistoryTable } from "@workspace/db";
import { loadCatalogDesigns, OWNER_CONFIRMED_CROSS_NAME_GROUP, seedOwnerConfirmedCrossNameGroupsInTransaction } from "./catalogDesignStore";

after(async () => { await pool.end(); });

test("owner-confirmed Oogie Boogie base and glow releases count once and preserve member data", async () => {
  const rollback = new Error("Oogie Boogie test rollback");
  const ids = ["58", "59", "105"];
  try {
    await db.transaction(async tx => {
      const before = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      assert.equal(before.length, 3);
      const states = await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids));
      const listings = await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids));
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.delete(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "58"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ));
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      const resolver = await loadCatalogDesigns(tx);
      const grouped = resolver.groupCatalogRecords(before);
      assert.equal(grouped.length, 1);
      assert.equal(grouped[0].id, "58");
      assert.deepEqual(grouped[0].releases.map(r => r.id), ids);
      assert.deepEqual(grouped[0].releases.map(r => r.year), [2017, 2017, 2019]);
      assert.deepEqual(grouped[0].releases.map(r => r.park), ["Disneyland Resort", "Magic Kingdom", "Disneyland Resort"]);
      for (const flag of ["owned", "wishlisted"] as const) {
        assert.equal(resolver.selectedDesignIds(ids.map(bucketId => ({
          bucketId, owned: true, wishlisted: true,
        })), flag).size, 1);
      }
      for (const other of ["78", "99", "129", "106"]) assert.notEqual(resolver.canonicalDesignId(other), "58");
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), before);
      assert.deepEqual(await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids)), states);
      assert.deepEqual(await tx.select().from(listingsTable).where(inArray(listingsTable.bucketId, ids)), listings);
      await seedOwnerConfirmedCrossNameGroupsInTransaction(tx);
      assert.equal((await tx.select().from(catalogDesignHistoryTable).where(and(
        eq(catalogDesignHistoryTable.canonicalId, "58"),
        eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP),
      ))).length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

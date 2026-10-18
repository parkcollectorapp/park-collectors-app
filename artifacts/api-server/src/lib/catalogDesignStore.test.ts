import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { db, pool, bucketsTable, bucketStatesTable, collectorProfilesTable, listingsTable, catalogDesignMembersTable } from "@workspace/db";
import { combineDesignsInTransaction, DesignCombinationError, loadCatalogDesigns } from "./catalogDesignStore";
import { updateDesignStateInTransaction } from "./catalogStateStore";
import { CombineCatalogDesignsBody } from "@workspace/api-zod";

after(async () => { await pool.end(); });

// These records exist only inside a rolled-back transaction. They never appear
// in the owner's catalog, trigger emails, or alter a real collector's selections.
test("database membership persists, unions selections, preserves releases/listings and clears all aliases", async () => {
  const rollback = new Error("test rollback");
  try {
    await db.transaction(async (tx) => {
      const prefix = `test-${randomUUID()}`;
      const ids = ["a", "b", "c", "d"].map((id) => `${prefix}-${id}`);
      const memberId = `${prefix}-member`;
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
});

test("API contract requires explicit identical-design confirmation", () => {
  const valid = { releaseIds: ["one", "two"], canonicalId: "one", confirmedIdentical: true };
  assert.equal(CombineCatalogDesignsBody.safeParse(valid).success, true);
  assert.equal(CombineCatalogDesignsBody.safeParse({ ...valid, confirmedIdentical: false }).success, false);
  assert.equal(CombineCatalogDesignsBody.safeParse({ releaseIds: ["one", "two"], canonicalId: "one" }).success, false);
  assert.equal(CombineCatalogDesignsBody.safeParse({ ...valid, releaseIds: ["one"] }).success, false);
});

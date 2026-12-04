import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { db, pool, bucketsTable, bucketStatesTable, catalogDesignMembersTable, collectorProfilesTable, listingsTable, catalogDesignHistoryTable } from "@workspace/db";
import {
  combineDesignsInTransaction,
  loadCatalogDesigns,
  seedSweetheartsRedSeparationInTransaction,
  SWEETHEARTS_RED_SEPARATION_CONFIRMATION,
} from "./catalogDesignStore";
import {
  previewSeparationInTransaction,
  restoreCombinationFromHistoryInTransaction,
  separateDesignInTransaction,
} from "./catalogDesignSeparation";
import { updateDesignStateInTransaction } from "./catalogStateStore";
import { SeparateCatalogDesignBody } from "@workspace/api-zod";

after(async () => { await pool.end(); });

test("owner-approved Sweethearts correction separates the red 2023 release and preserves collector rows", async () => {
  const rollback = new Error("rollback Sweethearts correction fixture");
  const ids = ["88", "187", "227"];
  try {
    await db.transaction(async tx => {
      const records = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      assert.equal(records.length, 3);
      const originalStates = await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids));
      await tx.delete(catalogDesignHistoryTable)
        .where(eq(catalogDesignHistoryTable.confirmedBy, SWEETHEARTS_RED_SEPARATION_CONFIRMATION));
      await tx.delete(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      await tx.insert(catalogDesignMembersTable).values(ids.map(releaseId => ({
        releaseId, canonicalId: "88", confirmedBy: "test-legacy-Sweethearts-group",
      })));

      assert.equal((await tx.select().from(catalogDesignHistoryTable)
        .where(eq(catalogDesignHistoryTable.confirmedBy, SWEETHEARTS_RED_SEPARATION_CONFIRMATION))).length, 0);
      const legacy = await loadCatalogDesigns(tx);
      assert.equal(legacy.canonicalDesignId("88"), "88");
      assert.deepEqual([...legacy.designReleaseIds("88")].sort(), [...ids].sort());
      assert.equal(await seedSweetheartsRedSeparationInTransaction(tx), true);
      const memberships = await tx.select({
        releaseId: catalogDesignMembersTable.releaseId,
        canonicalId: catalogDesignMembersTable.canonicalId,
      }).from(catalogDesignMembersTable).where(inArray(catalogDesignMembersTable.releaseId, ids));
      assert.deepEqual(
        memberships.map(row => [row.releaseId, row.canonicalId]).sort(([a], [b]) => a.localeCompare(b)),
        [["187", "187"], ["227", "88"], ["88", "88"]],
      );
      const resolver = await loadCatalogDesigns(tx);
      const designs = resolver.groupCatalogRecords(records);
      assert.deepEqual(designs.map(design => ({
        id: design.id, releaseIds: design.releases.map(release => release.id),
      })).sort((left, right) => left.id.localeCompare(right.id)), [
        { id: "187", releaseIds: ["187"] },
        { id: "88", releaseIds: ["88", "227"] },
      ]);
      assert.deepEqual(
        await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.bucketId, ids)),
        originalStates,
      );
      const history = await tx.select().from(catalogDesignHistoryTable)
        .where(eq(catalogDesignHistoryTable.confirmedBy, SWEETHEARTS_RED_SEPARATION_CONFIRMATION));
      assert.equal(history.length, 1);
      assert.equal(await seedSweetheartsRedSeparationInTransaction(tx), false);
      assert.equal((await tx.select().from(catalogDesignHistoryTable)
        .where(eq(catalogDesignHistoryTable.confirmedBy, SWEETHEARTS_RED_SEPARATION_CONFIRMATION))).length, 1);
      throw rollback;
    });
  } catch (error) {
    if (error !== rollback) throw error;
  }
});

test("reviewed separation preserves choices, links, listings, counts and atomic history", async () => {
  const rollback = new Error("rollback fixtures");
  const prefix = `test-${randomUUID()}`;
  try {
    await db.transaction(async tx => {
      const ids = ["a", "b", "c", "d"].map(s => `${prefix}-${s}`);
      const early = `${prefix}-early`, later = `${prefix}-later`;
      await tx.insert(bucketsTable).values(ids.map(id => ({
        id, name: "Transaction-only fixture", year: 2020, destination: "Fixture", park: "Fixture",
      })));
      await tx.insert(collectorProfilesTable).values([early, later].map(id => ({
        id, name: "Transaction-only fixture", email: `${id}@example.invalid`, phone: "fixture",
      })));
      await tx.insert(bucketStatesTable).values([
        { memberId: early, bucketId: ids[0], owned: true },
        { memberId: early, bucketId: ids[1], wishlisted: true },
      ]);
      const [listing] = await tx.insert(listingsTable).values({
        memberId: early, bucketId: ids[1], type: "sale", condition: "good", price: "5",
      }).returning();
      const originalRecords = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids));
      await combineDesignsInTransaction(tx, { releaseIds: ids, canonicalId: ids[0] }, early);
      await updateDesignStateInTransaction(tx, later, ids[0], { owned: true, wishlisted: true });
      await updateDesignStateInTransaction(tx, later, ids[1], { owned: false });
      const originalStates = await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.memberId, [early, later]));
      const input = { sourceId: ids[0], groups: [
        { canonicalId: ids[1], releaseIds: ids.slice(0, 2) },
        { canonicalId: ids[2], releaseIds: [ids[2]] },
        { canonicalId: ids[3], releaseIds: [ids[3]] },
      ] };
      const preview = await previewSeparationInTransaction(tx, input);
      assert.equal(preview.designs.length, 3);
      assert.equal(SeparateCatalogDesignBody.safeParse({ ...input, reviewToken: preview.reviewToken, confirmed: false }).success, false);
      for (const groups of [
        [input.groups[0]],
        [{ canonicalId: ids[3], releaseIds: ids.slice(0, 2) }, ...input.groups.slice(1)],
        [...input.groups, input.groups[0]],
        input.groups.slice(0, 2),
      ]) await assert.rejects(previewSeparationInTransaction(tx, { ...input, groups }));
      await assert.rejects(separateDesignInTransaction(tx, { ...input, reviewToken: "wrong" }, early), /changed/);

      const abort = new Error("abort save");
      await assert.rejects(tx.transaction(async savepoint => {
        await separateDesignInTransaction(savepoint, { ...input, reviewToken: preview.reviewToken }, early);
        throw abort;
      }), error => error === abort);
      assert.equal((await loadCatalogDesigns(tx)).canonicalDesignId(ids[1]), ids[0]);
      assert.equal((await tx.select().from(catalogDesignHistoryTable).where(eq(catalogDesignHistoryTable.confirmedBy, early))).length, 1);

      // A later owner confirmation invalidates even an otherwise identical plan.
      await combineDesignsInTransaction(tx, { releaseIds: ids, canonicalId: ids[1] }, early);
      await assert.rejects(separateDesignInTransaction(tx, { ...input, reviewToken: preview.reviewToken }, early), /changed/);
      const revised = { ...input, sourceId: ids[1] };
      const fresh = await previewSeparationInTransaction(tx, revised);
      const result = await separateDesignInTransaction(tx, { ...revised, reviewToken: fresh.reviewToken }, early);
      assert.equal(result.length, 3);
      const resolver = await loadCatalogDesigns(tx);
      assert.equal(resolver.groupCatalogRecords(originalRecords).length, 3);
      assert.equal(resolver.canonicalDesignId(ids[0]), ids[1]); // old canonical URL survives
      assert.equal(resolver.canonicalDesignId(ids[2]), ids[2]);
      assert.equal(resolver.designReleaseIds(ids[0]).length, 2);
      const earlier = originalStates.filter(s => s.memberId === early);
      assert.deepEqual([...resolver.selectedDesignIds(earlier, "owned")], [ids[1]]);
      assert.deepEqual([...resolver.selectedDesignIds(earlier, "wishlisted")], [ids[1]]);
      const laterStates = originalStates.filter(s => s.memberId === later);
      assert.equal(resolver.selectedDesignIds(laterStates, "owned").size, 0); // removal clears all aliases
      assert.equal(resolver.selectedDesignIds(laterStates, "wishlisted").size, 3);
      assert.deepEqual(await tx.select().from(bucketStatesTable).where(inArray(bucketStatesTable.memberId, [early, later])), originalStates);
      assert.deepEqual(await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, ids)), originalRecords);
      assert.deepEqual((await tx.select().from(listingsTable).where(eq(listingsTable.id, listing.id)))[0], listing);
      const history = await tx.select().from(catalogDesignHistoryTable).where(eq(catalogDesignHistoryTable.confirmedBy, early));
      const separation = history.find(h => h.releases.some(r => r.resultingCanonicalId));
      assert.ok(separation);
      assert.equal(new Set(separation.releases.map(r => r.resultingCanonicalId)).size, 3);
      await assert.rejects(separateDesignInTransaction(tx, { ...revised, reviewToken: fresh.reviewToken }, early));
      throw rollback;
    });
  } catch (error) { if (error !== rollback) throw error; }
  assert.equal((await db.select().from(bucketsTable).where(eq(bucketsTable.id, `${prefix}-a`))).length, 0);
});

test("history restore reverses a combine into its exact prior groups without changing collector states", async () => {
  const rollback = new Error("rollback fixtures");
  const prefix = `test-${randomUUID()}`;
  try {
    await db.transaction(async tx => {
      const ids = ["a", "b", "c", "d"].map(s => `${prefix}-${s}`);
      const owner = `${prefix}-owner`;
      await tx.insert(bucketsTable).values(ids.map(id => ({
        id, name: "Restore fixture design", year: 2020, destination: "Fixture", park: "Fixture",
      })));
      await tx.insert(collectorProfilesTable).values({
        id: owner, name: "Transaction-only fixture", email: `${owner}@example.invalid`, phone: "fixture",
      });
      await tx.insert(bucketStatesTable).values([
        { memberId: owner, bucketId: ids[0], owned: true },
        { memberId: owner, bucketId: ids[3], wishlisted: true },
      ]);

      await combineDesignsInTransaction(tx, { releaseIds: ids.slice(0, 2), canonicalId: ids[0] }, owner);
      await combineDesignsInTransaction(tx, { releaseIds: ids.slice(2), canonicalId: ids[2] }, owner);
      const combined = await combineDesignsInTransaction(tx, { releaseIds: ids, canonicalId: ids[2] }, owner);
      const history = (await tx.select().from(catalogDesignHistoryTable)
        .where(eq(catalogDesignHistoryTable.confirmedBy, owner)))
        .find(entry => entry.canonicalId === ids[2] && entry.releases.length === ids.length);
      assert.ok(history);
      const stateBefore = await tx.select().from(bucketStatesTable).where(eq(bucketStatesTable.memberId, owner));

      await assert.rejects(
        restoreCombinationFromHistoryInTransaction(tx, history.id, `${prefix}-other-owner`),
        /Only the owner who made this combination/,
      );
      const restored = await restoreCombinationFromHistoryInTransaction(tx, history.id, owner);
      assert.equal(restored.length, 2);
      assert.equal((await loadCatalogDesigns(tx)).canonicalDesignId(ids[1]), ids[0]);
      assert.equal((await loadCatalogDesigns(tx)).canonicalDesignId(ids[3]), ids[2]);
      assert.deepEqual(
        await tx.select().from(bucketStatesTable).where(eq(bucketStatesTable.memberId, owner)),
        stateBefore,
      );
      const newHistory = (await tx.select().from(catalogDesignHistoryTable)
        .where(eq(catalogDesignHistoryTable.confirmedBy, owner)))
        .find(entry => entry.id > history.id);
      assert.ok(newHistory);
      assert.equal(newHistory.releases.length, ids.length);
      assert.equal(new Set(newHistory.releases.map(release => release.resultingCanonicalId)).size, 2);
      await assert.rejects(
        restoreCombinationFromHistoryInTransaction(tx, history.id, owner),
        /A later owner decision changed these releases/,
      );
      assert.equal(combined.releases.length, ids.length);
      throw rollback;
    });
  } catch (error) { if (error !== rollback) throw error; }
  assert.equal((await db.select().from(bucketsTable).where(eq(bucketsTable.id, `${prefix}-a`))).length, 0);
});

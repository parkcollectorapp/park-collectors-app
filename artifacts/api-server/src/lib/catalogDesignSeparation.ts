import { createHash } from "node:crypto";
import {
  db, bucketsTable, catalogDesignMembersTable, catalogDesignHistoryTable,
} from "@workspace/db";
import { eq, gt, inArray } from "drizzle-orm";
import { catalogDesigns } from "./catalogDesigns";
import { DesignCombinationError, loadCatalogDesigns, lockDesignMembership } from "./catalogDesignStore";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type Separation = { sourceId: string; groups: { canonicalId: string; releaseIds: string[] }[] };

// Both preview and save inspect the same locked snapshot. No state rows are
// rewritten: the existing per-release flags already encode collector choices.
async function inspect(tx: Transaction, input: Separation) {
  await lockDesignMembership(tx);
  const previous = await loadCatalogDesigns(tx);
  const expectedIds = [...previous.designReleaseIds(input.sourceId)].sort();
  const ids = input.groups.flatMap(group => group.releaseIds);
  if (input.groups.length < 2 || input.groups.some(group =>
    !group.releaseIds.length || !group.releaseIds.includes(group.canonicalId)) ||
    new Set(ids).size !== ids.length) {
    throw new DesignCombinationError(400, "Choose at least two nonempty groups, each with its own display release. Assign every release exactly once.");
  }
  if (previous.canonicalDesignId(input.sourceId) !== input.sourceId ||
    expectedIds.length < 2 || JSON.stringify([...ids].sort()) !== JSON.stringify(expectedIds)) {
    throw new DesignCombinationError(409, "Design membership changed. Refresh and review all releases again.");
  }
  const records = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, expectedIds));
  if (records.length !== expectedIds.length) {
    throw new DesignCombinationError(409, "A release changed. Refresh the catalog.");
  }
  const members = await tx.select().from(catalogDesignMembersTable)
    .where(inArray(catalogDesignMembersTable.releaseId, expectedIds));
  const assignments = input.groups.flatMap(group => group.releaseIds.map(releaseId => ({
    releaseId, canonicalId: group.canonicalId,
  }))).sort((a, b) => a.releaseId.localeCompare(b.releaseId));
  const reviewToken = createHash("sha256").update(JSON.stringify({
    sourceId: input.sourceId, assignments,
    members: members.sort((a, b) => a.releaseId.localeCompare(b.releaseId)),
    records: records.sort((a, b) => a.id.localeCompare(b.id)),
  })).digest("hex");
  return {
    reviewToken, assignments, records, previous,
    designs: catalogDesigns(assignments).groupCatalogRecords(records),
  };
}

export function previewDesignSeparation(input: Separation) {
  return db.transaction(async tx => {
    const { reviewToken, designs } = await inspect(tx, input);
    return { reviewToken, designs };
  });
}

export async function separateDesignInTransaction(
  tx: Transaction, input: Separation & { reviewToken: string }, ownerId: string,
) {
  const snapshot = await inspect(tx, input);
  if (snapshot.reviewToken !== input.reviewToken) {
    throw new DesignCombinationError(409, "The reviewed design changed. Refresh and review the resulting groups again.");
  }
  const confirmedAt = new Date();
  const results = new Map(snapshot.assignments.map(row => [row.releaseId, row.canonicalId]));
  await tx.insert(catalogDesignHistoryTable).values({
    confirmedBy: ownerId, confirmedAt, canonicalId: input.sourceId,
    releases: snapshot.records.map(record => ({
      id: record.id, name: record.name, year: record.year,
      releaseDate: record.releaseDate, destination: record.destination, park: record.park,
      previousCanonicalId: snapshot.previous.canonicalDesignId(record.id),
      resultingCanonicalId: results.get(record.id)!,
    })),
  });
  // Keep explicit singleton memberships too: they prevent the legacy bootstrap
  // from recombining a pair the owner intentionally separated.
  for (const group of input.groups) {
    await tx.insert(catalogDesignMembersTable).values(group.releaseIds.map(releaseId => ({
      releaseId, canonicalId: group.canonicalId, confirmedBy: ownerId, confirmedAt,
    }))).onConflictDoUpdate({
      target: catalogDesignMembersTable.releaseId,
      set: { canonicalId: group.canonicalId, confirmedBy: ownerId, confirmedAt },
    });
  }
  return snapshot.designs;
}

export function separateDesign(input: Separation & { reviewToken: string }, ownerId: string) {
  return db.transaction(tx => separateDesignInTransaction(tx, input, ownerId));
}

export async function restoreCombinationFromHistoryInTransaction(
  tx: Transaction,
  historyId: number,
  ownerId: string,
) {
  await lockDesignMembership(tx);
  const [history] = await tx.select().from(catalogDesignHistoryTable)
    .where(eq(catalogDesignHistoryTable.id, historyId)).limit(1);
  if (!history) throw new DesignCombinationError(404, "The combination history entry was not found.");
  if (history.confirmedBy !== ownerId) {
    throw new DesignCombinationError(403, "Only the owner who made this combination can restore it.");
  }
  if (history.releases.length < 2 || history.releases.some(release => release.resultingCanonicalId)) {
    throw new DesignCombinationError(409, "Only a recorded combination can be restored this way.");
  }

  const releaseIds = history.releases.map(release => release.id);
  if (new Set(releaseIds).size !== releaseIds.length) {
    throw new DesignCombinationError(409, "The saved history contains duplicate release records.");
  }
  const releaseIdSet = new Set(releaseIds);
  const groupsByCanonical = new Map<string, string[]>();
  for (const release of history.releases) {
    if (!releaseIdSet.has(release.previousCanonicalId)) {
      throw new DesignCombinationError(409, "The saved history cannot restore a complete prior design group.");
    }
    const group = groupsByCanonical.get(release.previousCanonicalId) ?? [];
    group.push(release.id);
    groupsByCanonical.set(release.previousCanonicalId, group);
  }
  if (groupsByCanonical.size < 2) {
    throw new DesignCombinationError(409, "The saved history does not contain multiple prior designs.");
  }

  const laterHistory = await tx.select({ releases: catalogDesignHistoryTable.releases })
    .from(catalogDesignHistoryTable)
    .where(gt(catalogDesignHistoryTable.id, history.id));
  if (laterHistory.some(entry => entry.releases.some(release => releaseIdSet.has(release.id)))) {
    throw new DesignCombinationError(409, "A later owner decision changed these releases. Review the current catalog instead.");
  }

  const current = await loadCatalogDesigns(tx);
  const currentlyGroupedIds = [...current.designReleaseIds(history.canonicalId)].sort();
  if (JSON.stringify(currentlyGroupedIds) !== JSON.stringify([...releaseIds].sort())) {
    throw new DesignCombinationError(409, "These releases no longer match the combined design. Review the current catalog instead.");
  }
  const records = await tx.select({ id: bucketsTable.id }).from(bucketsTable)
    .where(inArray(bucketsTable.id, releaseIds));
  if (records.length !== releaseIds.length) {
    throw new DesignCombinationError(409, "A release from this history no longer exists.");
  }

  const input: Separation = {
    sourceId: history.canonicalId,
    groups: [...groupsByCanonical].map(([canonicalId, groupReleaseIds]) => ({
      canonicalId,
      releaseIds: groupReleaseIds,
    })),
  };
  const preview = await previewSeparationInTransaction(tx, input);
  return separateDesignInTransaction(
    tx,
    { ...input, reviewToken: preview.reviewToken },
    ownerId,
  );
}

export function restoreCombinationFromHistory(historyId: number, ownerId: string) {
  return db.transaction(tx => restoreCombinationFromHistoryInTransaction(tx, historyId, ownerId));
}

// Exported for rolled-back persistence tests without nested connections.
export async function previewSeparationInTransaction(tx: Transaction, input: Separation) {
  const { reviewToken, designs } = await inspect(tx, input);
  return { reviewToken, designs };
}

import { createHash } from "node:crypto";
import { db, bucketsTable, catalogDesignMembersTable, catalogDesignHistoryTable } from "@workspace/db";
import { inArray } from "drizzle-orm";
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

// Exported for rolled-back persistence tests without nested connections.
export async function previewSeparationInTransaction(tx: Transaction, input: Separation) {
  const { reviewToken, designs } = await inspect(tx, input);
  return { reviewToken, designs };
}

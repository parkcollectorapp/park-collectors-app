import { db, bucketsTable, catalogDesignMembersTable, catalogDesignHistoryTable } from "@workspace/db";
import { inArray, sql } from "drizzle-orm";
import { catalogDesigns } from "./catalogDesigns";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

// Serialize membership edits and collector state writes so a removal cannot race
// a combination and leave a selected release hidden inside the new design.
export async function lockDesignMembership(tx: Transaction) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(72819405)`);
}

export async function loadCatalogDesigns(client: Transaction | typeof db = db) {
  return catalogDesigns(await client.select().from(catalogDesignMembersTable));
}

// Data-only bootstrap of designs already explicitly confirmed by the owner.
// This is not schema migration or name-based inference. Never overwrite a later
// owner choice. Runs before the first catalog request (also after a catalog import).
export async function seedPreviouslyConfirmedDesign() {
  await db.transaction(async (tx) => {
    await lockDesignMembership(tx);
    const confirmedDesigns = [
      { releaseIds: ["24", "28"], canonicalId: "24" },
      { releaseIds: ["4", "7", "8"], canonicalId: "4" },
    ];
    for (const design of confirmedDesigns) {
      const releases = await tx.select({ id: bucketsTable.id, name: bucketsTable.name, year: bucketsTable.year })
        .from(bucketsTable)
        .where(inArray(bucketsTable.id, design.releaseIds));
      if (releases.length !== design.releaseIds.length) continue;
      if (design.canonicalId === "4" && releases.some(
        (release) => release.name !== "Mickey Snowman" ||
          (release.id === "4" && release.year !== 2010) ||
          (["7", "8"].includes(release.id) && release.year !== 2011),
      )) continue;
      const existing = await tx.select().from(catalogDesignMembersTable)
        .where(inArray(catalogDesignMembersTable.releaseId, design.releaseIds));
      if (existing.length) continue;
      await tx.insert(catalogDesignMembersTable).values(design.releaseIds.map((releaseId) => ({
        releaseId, canonicalId: design.canonicalId, confirmedBy: "prior-owner-confirmation",
      })));
    }
  });
}

export class DesignCombinationError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function combineDesigns(input: {
  releaseIds: string[];
  canonicalId: string;
}, ownerId: string) {
  return db.transaction((tx) => combineDesignsInTransaction(tx, input, ownerId));
}

export async function combineDesignsInTransaction(tx: Transaction, input: {
  releaseIds: string[];
  canonicalId: string;
}, ownerId: string) {
  await lockDesignMembership(tx);
  const requested = new Set(input.releaseIds);
  if (requested.size < 2 || requested.size !== input.releaseIds.length || !requested.has(input.canonicalId)) {
    throw new DesignCombinationError(400, "Select distinct releases and a display release from that selection.");
  }
  const records = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, input.releaseIds));
  if (records.length !== requested.size) {
    throw new DesignCombinationError(404, "A selected release no longer exists. Refresh the catalog.");
  }
  const previous = await loadCatalogDesigns(tx);
  const expanded = new Set(input.releaseIds.flatMap((id) => [...previous.designReleaseIds(id)]));
  if (expanded.size !== requested.size) {
    throw new DesignCombinationError(409, "Design membership changed. Refresh and review every release in the selected designs.");
  }
  // Keep every row and per-release selection; union is evaluated by the
  // shared resolver on read. Subsequent state removals clear the entire group.
  const confirmedAt = new Date();
  await tx.insert(catalogDesignHistoryTable).values({
    confirmedBy: ownerId,
    confirmedAt,
    canonicalId: input.canonicalId,
    releases: records.map((record) => ({
      id: record.id, name: record.name, year: record.year,
      releaseDate: record.releaseDate, destination: record.destination, park: record.park,
      previousCanonicalId: previous.canonicalDesignId(record.id),
    })).sort((a, b) => a.id.localeCompare(b.id)),
  });
  await tx.insert(catalogDesignMembersTable).values(input.releaseIds.map((releaseId) => ({
    releaseId, canonicalId: input.canonicalId, confirmedBy: ownerId, confirmedAt,
  }))).onConflictDoUpdate({
    target: catalogDesignMembersTable.releaseId,
    set: { canonicalId: input.canonicalId, confirmedBy: ownerId, confirmedAt },
  });
  return catalogDesigns(input.releaseIds.map((releaseId) => ({
    releaseId, canonicalId: input.canonicalId,
  }))).groupCatalogRecords(records)[0];
}

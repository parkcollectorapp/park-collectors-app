import { db, bucketsTable, bucketStatesTable } from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";
import { loadCatalogDesigns, lockDesignMembership } from "./catalogDesignStore";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type StateChange = { owned?: boolean; wishlisted?: boolean };

export async function updateDesignStateInTransaction(
  tx: Transaction, memberId: string, releaseId: string, change: StateChange,
) {
  await lockDesignMembership(tx);
  const { designReleaseIds } = await loadCatalogDesigns(tx);
  const buckets = await tx.select({ id: bucketsTable.id }).from(bucketsTable)
    .where(inArray(bucketsTable.id, [...designReleaseIds(releaseId)]));
  if (!buckets.length) return false;
  const old = await tx.select().from(bucketStatesTable).where(and(
    eq(bucketStatesTable.memberId, memberId),
    inArray(bucketStatesTable.bucketId, buckets.map((bucket) => bucket.id)),
  ));
  await tx.insert(bucketStatesTable).values(buckets.map((bucket) => ({
    memberId, bucketId: bucket.id,
    owned: change.owned ?? old.some((state) => state.owned),
    wishlisted: change.wishlisted ?? old.some((state) => state.wishlisted),
    updatedAt: new Date(),
  }))).onConflictDoUpdate({
    target: [bucketStatesTable.memberId, bucketStatesTable.bucketId],
    set: {
      ...(change.owned === undefined ? {} : { owned: change.owned }),
      ...(change.wishlisted === undefined ? {} : { wishlisted: change.wishlisted }),
      updatedAt: new Date(),
    },
  });
  return true;
}

export function updateDesignState(memberId: string, releaseId: string, change: StateChange) {
  return db.transaction((tx) => updateDesignStateInTransaction(tx, memberId, releaseId, change));
}

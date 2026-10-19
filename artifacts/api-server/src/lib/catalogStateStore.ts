import { db, bucketsTable, bucketRatingsTable, bucketStatesTable } from "@workspace/db";
import { and, eq, inArray } from "drizzle-orm";
import { loadCatalogDesigns, lockDesignMembership } from "./catalogDesignStore";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
type StateChange = {
  owned?: boolean;
  wishlisted?: boolean;
  purchasePrice?: number | null;
  purchaseLocation?: string | null;
  memory?: string | null;
  designAppeal?: number | null;
  overallAssessment?: number | null;
  rarityLimitedProduction?: number | null;
  interactiveFeatures?: number | null;
  collectorValuePotential?: number | null;
  overallRating?: number | null;
};

export async function updateDesignStateInTransaction(
  tx: Transaction, memberId: string, releaseId: string, change: StateChange,
) {
  await lockDesignMembership(tx);
  const { designReleaseIds, canonicalDesignId } = await loadCatalogDesigns(tx);
  const releaseIds = [...designReleaseIds(releaseId)];
  const canonicalId = canonicalDesignId(releaseId);
  const buckets = await tx.select({ id: bucketsTable.id }).from(bucketsTable)
    .where(inArray(bucketsTable.id, releaseIds));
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

  const detailFields = ["purchasePrice", "purchaseLocation", "memory"] as const;
  if (detailFields.some((field) => change[field] !== undefined)) {
    const oldCanonical = old.find((state) => state.bucketId === canonicalId);
    await tx.insert(bucketStatesTable).values({
      memberId,
      bucketId: canonicalId,
      owned: change.owned ?? old.some((state) => state.owned),
      wishlisted: change.wishlisted ?? old.some((state) => state.wishlisted),
      purchasePrice: change.purchasePrice === undefined
        ? oldCanonical?.purchasePrice ?? null
        : change.purchasePrice === null ? null : String(change.purchasePrice),
      purchaseLocation: change.purchaseLocation === undefined
        ? oldCanonical?.purchaseLocation ?? null
        : change.purchaseLocation,
      memory: change.memory === undefined ? oldCanonical?.memory ?? null : change.memory,
      updatedAt: new Date(),
    }).onConflictDoUpdate({
      target: [bucketStatesTable.memberId, bucketStatesTable.bucketId],
      set: {
        ...(change.purchasePrice === undefined ? {} : {
          purchasePrice: change.purchasePrice === null ? null : String(change.purchasePrice),
        }),
        ...(change.purchaseLocation === undefined ? {} : { purchaseLocation: change.purchaseLocation }),
        ...(change.memory === undefined ? {} : { memory: change.memory }),
        updatedAt: new Date(),
      },
    });
  }

  const ratingFields = [
    "designAppeal",
    "overallAssessment",
    "rarityLimitedProduction",
    "interactiveFeatures",
    "collectorValuePotential",
    "overallRating",
  ] as const;
  if (ratingFields.some((field) => change[field] !== undefined)) {
    const oldRatings = await tx.select().from(bucketRatingsTable).where(and(
      eq(bucketRatingsTable.memberId, memberId),
      inArray(bucketRatingsTable.bucketId, releaseIds),
    ));
    const previous = oldRatings.find((row) => row.bucketId === canonicalId) ??
      oldRatings.sort((left, right) => right.updatedAt.getTime() - left.updatedAt.getTime())[0];
    const next = {
      designAppeal: change.designAppeal === undefined ? previous?.designAppeal ?? null : change.designAppeal,
      overallAssessment: change.overallAssessment === undefined ? previous?.overallAssessment ?? null : change.overallAssessment,
      rarityLimitedProduction: change.rarityLimitedProduction === undefined ? previous?.rarityLimitedProduction ?? null : change.rarityLimitedProduction,
      interactiveFeatures: change.interactiveFeatures === undefined ? previous?.interactiveFeatures ?? null : change.interactiveFeatures,
      collectorValuePotential: change.collectorValuePotential === undefined ? previous?.collectorValuePotential ?? null : change.collectorValuePotential,
      rating: change.overallRating === undefined ? previous?.rating ?? null : change.overallRating,
    };
    await tx.delete(bucketRatingsTable).where(and(
      eq(bucketRatingsTable.memberId, memberId),
      inArray(bucketRatingsTable.bucketId, releaseIds),
    ));
    if (Object.values(next).some((value) => value !== null)) {
      await tx.insert(bucketRatingsTable).values({
        memberId,
        bucketId: canonicalId,
        ...next,
        updatedAt: new Date(),
      });
    }
  }
  return true;
}

export function updateDesignState(memberId: string, releaseId: string, change: StateChange) {
  return db.transaction((tx) => updateDesignStateInTransaction(tx, memberId, releaseId, change));
}

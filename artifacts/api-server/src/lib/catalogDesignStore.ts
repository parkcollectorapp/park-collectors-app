import { db, bucketsTable, catalogDesignMembersTable, catalogDesignHistoryTable } from "@workspace/db";
import { eq, inArray, sql } from "drizzle-orm";
import { catalogDesigns, type CatalogRecord } from "./catalogDesigns";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
export const EXACT_NAME_GROUP_CONFIRMATION = "owner-approved-exact-name-rule";
export const OWNER_CONFIRMED_CROSS_NAME_GROUP = "owner-confirmed-cross-name-identical-design";
export const SWEETHEARTS_RED_SEPARATION_CONFIRMATION = "owner-approved-sweethearts-red-balloon-separation";

type ConfirmedCrossNameDesignGroup = {
  canonicalId: string;
  releases: { id: string; name: string }[];
};

const ownerConfirmedCrossNameGroups: ConfirmedCrossNameDesignGroup[] = [
  {
    canonicalId: "176",
    releases: [
      { id: "176", name: "Mr. Toad's Wild Ride" },
      { id: "205", name: "Mr. Toad with Disney100 Strap" },
    ],
  },
  {
    canonicalId: "58",
    releases: [
      { id: "58", name: "Oogie Boogie Glow-in-the-Dark" },
      { id: "59", name: "Oogie Boogie Glow-in-the-Dark" },
      { id: "105", name: "Oogie Boogie Colorful Base" },
    ],
  },
  {
    canonicalId: "94",
    releases: [
      { id: "94", name: "Millennium Falcon Light-Up" },
      { id: "117", name: "Millennium Falcon" },
      { id: "136", name: "Millennium Falcon" },
      { id: "234", name: "Millennium Falcon" },
    ],
  },
  {
    canonicalId: "85",
    releases: [
      { id: "85", name: "Classic Mickey Balloon" },
      { id: "109", name: "Arendelle Mickey Balloon" },
    ],
  },
  {
    canonicalId: "12",
    releases: [
      { id: "12", name: "Santa Mickey" },
      { id: "19", name: "Christmas Santa Mickey" },
      { id: "21", name: "Santa Mickey" },
      { id: "135", name: "Santa Mickey" },
    ],
  },
  {
    canonicalId: "53",
    releases: [
      { id: "53", name: "Cinderella Pumpkin Carriage" },
      { id: "338", name: "Cinderella Carriage" },
    ],
  },
  {
    canonicalId: "131",
    releases: [
      { id: "131", name: "Beauty and the Beast Enchanted Rose" },
      { id: "357", name: "Beauty and the Beast Stained-Glass Lantern" },
    ],
  },
  {
    canonicalId: "20",
    releases: [
      { id: "20", name: "Santa Little Green Alien" },
      { id: "83", name: "Santa Alien" },
    ],
  },
  {
    canonicalId: "200",
    releases: [
      { id: "32", name: "Cinderella Coach" },
      { id: "33", name: "Cinderella Coach" },
      { id: "49", name: "Cinderella Coach" },
      { id: "54", name: "Cinderella Coach" },
      { id: "190", name: "Disney100 Cinderella Coach Premium" },
      { id: "200", name: "Disney100 Cinderella Coach Premium" },
    ],
  },
  {
    canonicalId: "13",
    releases: [
      { id: "13", name: "Flying Dumbo" },
      { id: "14", name: "Dumbo" },
      { id: "69", name: "Dumbo" },
    ],
  },
  {
    canonicalId: "192",
    releases: [
      { id: "192", name: "Perfect Picnic Basket" },
      { id: "201", name: "Perfect Picnic Basket" },
      { id: "207", name: "Food & Wine Perfect Picnic Basket" },
    ],
  },
  {
    canonicalId: "172",
    releases: [
      { id: "172", name: "Rainbow Disney Pride Mickey Balloon" },
      { id: "202", name: "Pride Mickey Balloon" },
      { id: "204", name: "Disneyland Paris Pride Mickey" },
    ],
  },
  {
    canonicalId: "95",
    releases: [
      { id: "95", name: "Professor Phineas Plump" },
      { id: "100", name: "Phineas Hitchhiking Ghost" },
    ],
  },
  {
    canonicalId: "73",
    releases: [
      { id: "73", name: "Sulley — Pixar Fest" },
      { id: "84", name: "Sulley" },
      { id: "86", name: "Sulley" },
    ],
  },
  {
    canonicalId: "60",
    releases: [
      { id: "60", name: "Holiday Pluto" },
      { id: "81", name: "Pluto Green Christmas Sweater" },
      { id: "82", name: "Holiday Pluto" },
    ],
  },
  {
    canonicalId: "88",
    releases: [
      { id: "88", name: "Sweethearts Nite Minnie Balloon" },
      { id: "227", name: "Polka-Dot Valentine Mickey Balloon" },
    ],
  },
  {
    canonicalId: "286",
    releases: [
      { id: "286", name: "70th Celebration Talking Mickey Mouse" },
      { id: "291", name: "Talking Mickey Mouse" },
      { id: "315", name: "Talking Mickey Celebration" },
    ],
  },
  {
    canonicalId: "281",
    releases: [
      { id: "281", name: "Death Star" },
      { id: "274", name: "Death Star Light-Up" },
      { id: "283", name: "Death Star Light-Up" },
    ],
  },
  {
    canonicalId: "universal-orlando-blue-gyrosphere-2024",
    releases: [
      { id: "universal-orlando-blue-gyrosphere-2024", name: "Blue and Gyrosphere Popcorn Bucket" },
      { id: "universal-japan-raptor-gyrosphere", name: "Baby Raptor and Gyrosphere Popcorn Bucket" },
    ],
  },
];

// Serialize membership edits and collector state writes so a removal cannot race
// a combination and leave a selected release hidden inside the new design.
export async function lockDesignMembership(tx: Transaction) {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(72819405)`);
}

export async function loadCatalogDesigns(client: Transaction | typeof db = db) {
  return catalogDesigns(await client.select().from(catalogDesignMembersTable));
}

async function seedPreviouslyConfirmedDesignInTransaction(tx: Transaction) {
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
  const records = await tx.select().from(bucketsTable);
  await seedExactNameDesignGroupsInTransaction(tx, records);
  await seedOwnerConfirmedCrossNameGroupsInTransaction(tx, ownerConfirmedCrossNameGroups, true);
  await seedSweetheartsRedSeparationInTransaction(tx);
}

export async function seedOwnerConfirmedCrossNameGroupsInTransaction(
  tx: Transaction,
  groups: readonly ConfirmedCrossNameDesignGroup[] = ownerConfirmedCrossNameGroups,
  membershipLockHeld = false,
) {
  if (!membershipLockHeld) await lockDesignMembership(tx);
  const handledHistory = await tx.select({
    canonicalId: catalogDesignHistoryTable.canonicalId,
    releases: catalogDesignHistoryTable.releases,
  }).from(catalogDesignHistoryTable)
    .where(eq(catalogDesignHistoryTable.confirmedBy, OWNER_CONFIRMED_CROSS_NAME_GROUP));

  for (const group of groups) {
    const ids = group.releases.map((release) => release.id);
    const records = await tx.select({ id: bucketsTable.id, name: bucketsTable.name })
      .from(bucketsTable)
      .where(inArray(bucketsTable.id, ids));
    if (records.length !== ids.length || group.releases.some((expected) =>
      records.find((record) => record.id === expected.id)?.name !== expected.name,
    )) continue;

    // A prior complete seeded combination followed by a later owner split must
    // stay split. Older snapshots may predate an explicitly approved release.
    if (handledHistory.some((entry) =>
      entry.canonicalId === group.canonicalId &&
      group.releases.every((expected) => entry.releases.some((release) => release.id === expected.id)),
    )) continue;

    const previous = await loadCatalogDesigns(tx);
    const expandedIds = new Set(ids.flatMap((id) => [...previous.designReleaseIds(id)]));
    const existingDesignIds = new Set([...expandedIds].map((id) => previous.canonicalDesignId(id)));
    if (existingDesignIds.size < 2) continue;

    await combineDesignsInTransaction(tx, {
      releaseIds: [...expandedIds],
      canonicalId: group.canonicalId,
    }, OWNER_CONFIRMED_CROSS_NAME_GROUP, true);
  }
}

// Apply the owner's reviewed correction only to the known legacy three-release
// group. It writes membership and audit history only; collector flags, listings,
// and the underlying release records are unchanged.
export async function seedSweetheartsRedSeparationInTransaction(tx: Transaction) {
  const confirmation = await tx.select({ id: catalogDesignHistoryTable.id })
    .from(catalogDesignHistoryTable)
    .where(eq(catalogDesignHistoryTable.confirmedBy, SWEETHEARTS_RED_SEPARATION_CONFIRMATION))
    .limit(1);
  if (confirmation.length) return false;

  const current = await loadCatalogDesigns(tx);
  const legacyIds = ["88", "187", "227"];
  if (
    current.canonicalDesignId("88") !== "88" ||
    JSON.stringify([...current.designReleaseIds("88")].sort()) !== JSON.stringify([...legacyIds].sort())
  ) return false;

  const expectedNames = new Map([
    ["88", "Sweethearts Nite Minnie Balloon"],
    ["187", "Sweethearts' Nite Mickey Balloon"],
    ["227", "Polka-Dot Valentine Mickey Balloon"],
  ]);
  const records = await tx.select().from(bucketsTable).where(inArray(bucketsTable.id, legacyIds));
  if (records.length !== legacyIds.length || records.some(record => expectedNames.get(record.id) !== record.name)) return false;

  const confirmedAt = new Date();
  const resultingCanonicalId = new Map([
    ["88", "88"], ["187", "187"], ["227", "88"],
  ]);
  await tx.insert(catalogDesignHistoryTable).values({
    confirmedBy: SWEETHEARTS_RED_SEPARATION_CONFIRMATION,
    confirmedAt,
    canonicalId: "88",
    releases: records.map(record => ({
      id: record.id,
      name: record.name,
      year: record.year,
      releaseDate: record.releaseDate,
      destination: record.destination,
      park: record.park,
      previousCanonicalId: current.canonicalDesignId(record.id),
      resultingCanonicalId: resultingCanonicalId.get(record.id)!,
    })),
  });
  await tx.insert(catalogDesignMembersTable).values(records.map(record => ({
    releaseId: record.id,
    canonicalId: resultingCanonicalId.get(record.id)!,
    confirmedBy: SWEETHEARTS_RED_SEPARATION_CONFIRMATION,
    confirmedAt,
  }))).onConflictDoUpdate({
    target: catalogDesignMembersTable.releaseId,
    set: {
      canonicalId: sql`excluded.canonical_id`,
      confirmedBy: SWEETHEARTS_RED_SEPARATION_CONFIRMATION,
      confirmedAt,
    },
  });
  return true;
}

// Apply the owner's approved exact-name grouping rule to current catalog rows.
// Existing split groups are left alone, so an explicit separation is not undone.
export async function seedExactNameDesignGroupsInTransaction(
  tx: Transaction,
  records: CatalogRecord[],
  confirmedBy = EXACT_NAME_GROUP_CONFIRMATION,
) {
  const groups = new Map<string, CatalogRecord[]>();
  for (const record of records) {
    const group = groups.get(record.name) ?? [];
    group.push(record);
    groups.set(record.name, group);
  }
  let createdGroups = 0;
  let includedReleases = 0;

  for (const releases of groups.values()) {
    if (releases.length < 2) continue;
    releases.sort((a, b) =>
      (a.releaseDate ?? "9999").localeCompare(b.releaseDate ?? "9999") ||
      a.id.localeCompare(b.id),
    );
    const ids = releases.map((release) => release.id);
    const existing = await tx.select().from(catalogDesignMembersTable)
      .where(inArray(catalogDesignMembersTable.releaseId, ids));
    const existingById = new Map(existing.map((member) => [member.releaseId, member]));
    const existingCanonicalIds = new Set(existing.map((member) => member.canonicalId));

    // Multiple canonical IDs mean an owner has deliberately split this name
    // into separate designs. Do not undo that choice automatically.
    if (existingCanonicalIds.size > 1) continue;
    const canonicalId = existing[0]?.canonicalId ?? releases[0].id;
    if (!ids.includes(canonicalId)) continue;

    const missing = releases.filter((release) => !existingById.has(release.id));
    if (!missing.length) continue;

    const confirmedAt = new Date();
    const previousCanonicalId = (id: string) => existingById.get(id)?.canonicalId ?? id;
    await tx.insert(catalogDesignHistoryTable).values({
      confirmedBy,
      confirmedAt,
      canonicalId,
      releases: releases.map((release) => ({
        id: release.id,
        name: release.name,
        year: release.year,
        releaseDate: release.releaseDate,
        destination: release.destination,
        park: release.park,
        previousCanonicalId: previousCanonicalId(release.id),
      })).sort((a, b) => a.id.localeCompare(b.id)),
    });
    await tx.insert(catalogDesignMembersTable).values(missing.map((release) => ({
      releaseId: release.id,
      canonicalId,
      confirmedBy,
      confirmedAt,
    })));
    createdGroups += 1;
    includedReleases += missing.length;
  }
  return { createdGroups, includedReleases };
}

// Data-only bootstrap of owner-approved design groupings. Never overwrite an
// existing owner choice. Import callers pass their transaction so bootstrap writes
// commit or roll back with the catalog and alert queue.
export async function seedPreviouslyConfirmedDesign(tx?: Transaction) {
  if (tx) {
    await seedPreviouslyConfirmedDesignInTransaction(tx);
    return;
  }
  await db.transaction(seedPreviouslyConfirmedDesignInTransaction);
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
}, ownerId: string, membershipLockHeld = false) {
  if (!membershipLockHeld) await lockDesignMembership(tx);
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

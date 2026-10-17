import { Router, type IRouter, type Request, type Response } from "express";
import { clerkClient, getAuth } from "@clerk/express";
import {
  and,
  count,
  desc,
  eq,
  gte,
  inArray,
} from "drizzle-orm";
import {
  bucketsTable,
  bucketStatesTable,
  collectorProfilesTable,
  db,
  listingsTable,
  releaseAlertDeliveriesTable,
} from "@workspace/db";
import {
  startReleaseAlertWorker,
  wakeReleaseAlertWorker,
} from "../lib/releaseAlerts";
import {
  CreateListingBody,
  CreateListingResponse,
  DeleteListingParams,
  DeleteListingResponse,
  EditListingBody,
  EditListingParams,
  EditListingResponse,
  GetAdminStatsResponse,
  GetBucketParams,
  GetBucketResponse,
  GetBucketsResponse,
  GetCollectorSummaryResponse,
  GetListingsResponse,
  GetMemberParams,
  GetMemberResponse,
  GetMembersResponse,
  GetMyProfileResponse,
  GetMyShelfResponse,
  GetReleasesResponse,
  ImportCatalogBody,
  ImportCatalogResponse,
  SaveMyProfileBody,
  SaveMyProfileResponse,
  UpdateBucketStateBody,
  UpdateBucketStateParams,
  UpdateBucketStateResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();
startReleaseAlertWorker();
const TARGET_BUCKET_COUNT = 366;
const EMPTY_BUCKETS = {
  characters: [] as string[],
  seasons: [] as string[],
  festivals: [] as string[],
};

function currentUserId(req: Request): string | null {
  return getAuth(req).userId ?? null;
}

function isAdminEmail(email: string): boolean {
  const configured = process.env.POPCORN_ADMIN_EMAIL?.trim().toLowerCase();
  return !!configured && email.trim().toLowerCase() === configured;
}

function bucketResult(bucket: typeof bucketsTable.$inferSelect) {
  const recentCutoff = new Date();
  recentCutoff.setDate(recentCutoff.getDate() - 90);
  const date = bucket.releaseDate ? new Date(`${bucket.releaseDate}T00:00:00`) : null;
  return {
    id: bucket.id,
    name: bucket.name,
    year: bucket.year,
    releaseDate: bucket.releaseDate,
    datePrecision: bucket.datePrecision,
    destination: bucket.destination,
    park: bucket.park,
    notes: bucket.notes,
    verification: bucket.verification,
    characters: bucket.characters ?? [],
    seasons: bucket.seasons ?? [],
    festivals: bucket.festivals ?? [],
    owned: bucket.owned,
    imageUrl: bucket.imageUrl,
    isNew: !!date && date >= recentCutoff,
  };
}

async function getProfile(id: string) {
  const [profile] = await db
    .select()
    .from(collectorProfilesTable)
    .where(eq(collectorProfilesTable.id, id))
    .limit(1);
  return profile;
}

async function requireProfile(req: Request, res: Response): Promise<string | null> {
  const id = currentUserId(req);
  if (!id) {
    res.status(401).json({ error: "Sign in is required." });
    return null;
  }
  const profile = await getProfile(id);
  if (!profile) {
    res.status(403).json({ error: "Complete your collector profile first." });
    return null;
  }
  return id;
}

async function rowsForShelf(memberId: string) {
  const states = await db
    .select()
    .from(bucketStatesTable)
    .where(eq(bucketStatesTable.memberId, memberId));
  const ownedIds = states.filter((state) => state.owned).map((state) => state.bucketId);
  const wishlistIds = states
    .filter((state) => state.wishlisted)
    .map((state) => state.bucketId);
  const [ownedRows, wishRows, listingRows] = await Promise.all([
    ownedIds.length
      ? db.select().from(bucketsTable).where(inArray(bucketsTable.id, ownedIds))
      : Promise.resolve([]),
    wishlistIds.length
      ? db.select().from(bucketsTable).where(inArray(bucketsTable.id, wishlistIds))
      : Promise.resolve([]),
    db
      .select({
        id: listingsTable.id,
        bucketId: listingsTable.bucketId,
        bucketName: bucketsTable.name,
        memberId: listingsTable.memberId,
        memberName: collectorProfilesTable.name,
        type: listingsTable.type,
        price: listingsTable.price,
        condition: listingsTable.condition,
        notes: listingsTable.notes,
        createdAt: listingsTable.createdAt,
      })
      .from(listingsTable)
      .innerJoin(bucketsTable, eq(listingsTable.bucketId, bucketsTable.id))
      .innerJoin(
        collectorProfilesTable,
        eq(listingsTable.memberId, collectorProfilesTable.id),
      )
      .where(eq(listingsTable.memberId, memberId))
      .orderBy(desc(listingsTable.createdAt)),
  ]);
  return {
    owned: ownedRows.map(bucketResult),
    wishlist: wishRows.map(bucketResult),
    listings: listingRows.map((listing) => ({
      ...listing,
      id: String(listing.id),
      price: Number(listing.price),
      createdAt: listing.createdAt.toISOString(),
    })),
  };
}

async function publicMemberRows() {
  const profiles = await db
    .select()
    .from(collectorProfilesTable)
    .where(eq(collectorProfilesTable.shareCollection, true));
  const states = await db.select().from(bucketStatesTable);
  const listings = await db.select({ memberId: listingsTable.memberId }).from(listingsTable);
  return profiles.map((profile) => {
    const memberStates = states.filter((state) => state.memberId === profile.id);
    return {
      id: profile.id,
      name: profile.name,
      ownedCount: memberStates.filter((state) => state.owned).length,
      wishlistCount: memberStates.filter((state) => state.wishlisted).length,
      listingCount: listings.filter((listing) => listing.memberId === profile.id).length,
      email: profile.showContact ? profile.email : null,
      phone: profile.showContact ? profile.phone : null,
    };
  });
}

async function getAdminEmail(req: Request): Promise<string | null> {
  const id = currentUserId(req);
  if (!id || !process.env.POPCORN_ADMIN_EMAIL) return null;
  const user = await clerkClient.users.getUser(id);
  const email = user.primaryEmailAddress?.emailAddress;
  return email && isAdminEmail(email) ? email : null;
}

router.get("/collectors/summary", async (_req, res): Promise<void> => {
  const [[bucketCount], [memberCount], [listingCount]] = await Promise.all([
    db.select({ value: count() }).from(bucketsTable),
    db.select({ value: count() }).from(collectorProfilesTable),
    db.select({ value: count() }).from(listingsTable),
  ]);
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 90);
  const cutoffDate = cutoff.toISOString().slice(0, 10);
  const [recent] = await db
    .select({ value: count() })
    .from(bucketsTable)
    .where(gte(bucketsTable.releaseDate, cutoffDate));
  res.json(
    GetCollectorSummaryResponse.parse({
      catalogCount: bucketCount.value,
      targetCount: TARGET_BUCKET_COUNT,
      newCount: recent.value,
      memberCount: memberCount.value,
      listingCount: listingCount.value,
    }),
  );
});

router.get("/collectors/buckets", async (_req, res): Promise<void> => {
  const rows = await db.select().from(bucketsTable).orderBy(desc(bucketsTable.year));
  res.json(GetBucketsResponse.parse(rows.map(bucketResult)));
});

router.get("/collectors/buckets/:id", async (req, res): Promise<void> => {
  const params = GetBucketParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const [bucket] = await db
    .select()
    .from(bucketsTable)
    .where(eq(bucketsTable.id, params.data.id))
    .limit(1);
  if (!bucket) {
    res.status(404).json({ error: "Bucket not found." });
    return;
  }
  res.json(GetBucketResponse.parse(bucketResult(bucket)));
});

router.get("/collectors/releases", async (_req, res): Promise<void> => {
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 90);
  const rows = await db
    .select()
    .from(bucketsTable)
    .where(gte(bucketsTable.releaseDate, cutoff.toISOString().slice(0, 10)))
    .orderBy(desc(bucketsTable.releaseDate))
    .limit(60);
  res.json(GetReleasesResponse.parse(rows.map(bucketResult)));
});

router.get("/collectors/me", async (req, res): Promise<void> => {
  const id = currentUserId(req);
  if (!id) {
    res.status(401).json({ error: "Sign in is required." });
    return;
  }
  const profile = await getProfile(id);
  if (!profile) {
    res.status(404).json({ error: "Collector profile not found." });
    return;
  }
  res.json(
    GetMyProfileResponse.parse({
      ...profile,
      joinedAt: profile.joinedAt.toISOString(),
      isAdmin: isAdminEmail(profile.email),
    }),
  );
});

router.put("/collectors/me", async (req, res): Promise<void> => {
  const id = currentUserId(req);
  if (!id) {
    res.status(401).json({ error: "Sign in is required." });
    return;
  }
  const parsed = SaveMyProfileBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (parsed.data.groupConfirmed !== true) {
    res.status(400).json({ error: "Facebook group confirmation is required." });
    return;
  }
  const user = await clerkClient.users.getUser(id);
  const email = user.primaryEmailAddress?.emailAddress;
  if (!email) {
    res.status(400).json({ error: "A verified email address is required." });
    return;
  }
  const [profile] = await db
    .insert(collectorProfilesTable)
    .values({
      id,
      name: parsed.data.name,
      phone: parsed.data.phone,
      email,
      shareCollection: parsed.data.shareCollection,
      showContact: parsed.data.showContact,
      releaseEmails: parsed.data.releaseEmails,
      groupConfirmed: true,
    })
    .onConflictDoUpdate({
      target: collectorProfilesTable.id,
      set: {
        name: parsed.data.name,
        phone: parsed.data.phone,
        email,
        shareCollection: parsed.data.shareCollection,
        showContact: parsed.data.showContact,
        releaseEmails: parsed.data.releaseEmails,
        groupConfirmed: true,
      },
    })
    .returning();
  res.json(
    SaveMyProfileResponse.parse({
      ...profile,
      joinedAt: profile.joinedAt.toISOString(),
      isAdmin: isAdminEmail(email),
    }),
  );
});

router.get("/collectors/shelf", async (req, res): Promise<void> => {
  const id = await requireProfile(req, res);
  if (!id) return;
  res.json(GetMyShelfResponse.parse(await rowsForShelf(id)));
});

router.patch("/collectors/buckets/:id/state", async (req, res): Promise<void> => {
  const memberId = await requireProfile(req, res);
  if (!memberId) return;
  const params = UpdateBucketStateParams.safeParse(req.params);
  const parsed = UpdateBucketStateBody.safeParse(req.body);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [bucket] = await db
    .select({ id: bucketsTable.id })
    .from(bucketsTable)
    .where(eq(bucketsTable.id, params.data.id))
    .limit(1);
  if (!bucket) {
    res.status(404).json({ error: "Bucket not found." });
    return;
  }
  const old = await db
    .select()
    .from(bucketStatesTable)
    .where(
      and(
        eq(bucketStatesTable.memberId, memberId),
        eq(bucketStatesTable.bucketId, params.data.id),
      ),
    )
    .limit(1);
  await db
    .insert(bucketStatesTable)
    .values({
      memberId,
      bucketId: params.data.id,
      owned: parsed.data.owned ?? old[0]?.owned ?? false,
      wishlisted: parsed.data.wishlisted ?? old[0]?.wishlisted ?? false,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [bucketStatesTable.memberId, bucketStatesTable.bucketId],
      set: {
        ...(parsed.data.owned === undefined ? {} : { owned: parsed.data.owned }),
        ...(parsed.data.wishlisted === undefined
          ? {}
          : { wishlisted: parsed.data.wishlisted }),
        updatedAt: new Date(),
      },
    });
  res.json(UpdateBucketStateResponse.parse({ success: true }));
});

router.get("/collectors/listings", async (_req, res): Promise<void> => {
  const rows = await db
    .select({
      id: listingsTable.id,
      bucketId: listingsTable.bucketId,
      bucketName: bucketsTable.name,
      memberId: listingsTable.memberId,
      memberName: collectorProfilesTable.name,
      type: listingsTable.type,
      price: listingsTable.price,
      condition: listingsTable.condition,
      notes: listingsTable.notes,
      createdAt: listingsTable.createdAt,
    })
    .from(listingsTable)
    .innerJoin(bucketsTable, eq(listingsTable.bucketId, bucketsTable.id))
    .innerJoin(collectorProfilesTable, eq(listingsTable.memberId, collectorProfilesTable.id))
    .orderBy(desc(listingsTable.createdAt));
  res.json(
    GetListingsResponse.parse(
      rows.map((row) => ({
        ...row,
        id: String(row.id),
        price: Number(row.price),
        createdAt: row.createdAt.toISOString(),
      })),
    ),
  );
});

router.post("/collectors/listings", async (req, res): Promise<void> => {
  const memberId = await requireProfile(req, res);
  if (!memberId) return;
  const parsed = CreateListingBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [bucket] = await db
    .select()
    .from(bucketsTable)
    .where(eq(bucketsTable.id, parsed.data.bucketId))
    .limit(1);
  if (!bucket) {
    res.status(404).json({ error: "Bucket not found." });
    return;
  }
  const profile = await getProfile(memberId);
  if (!profile) {
    res.status(403).json({ error: "Complete your collector profile first." });
    return;
  }
  const [listing] = await db
    .insert(listingsTable)
    .values({ ...parsed.data, price: String(parsed.data.price), memberId })
    .returning();
  res.status(201).json(
    CreateListingResponse.parse({
      ...listing,
      id: String(listing.id),
      bucketName: bucket.name,
      memberName: profile.name,
      price: Number(listing.price),
      createdAt: listing.createdAt.toISOString(),
    }),
  );
});

router.put("/collectors/listings/:id", async (req, res): Promise<void> => {
  const memberId = await requireProfile(req, res);
  if (!memberId) return;
  const params = EditListingParams.safeParse(req.params);
  const parsed = EditListingBody.safeParse(req.body);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const [row] = await db
    .update(listingsTable)
    .set({ ...parsed.data, price: String(parsed.data.price) })
    .where(and(eq(listingsTable.id, Number(params.data.id)), eq(listingsTable.memberId, memberId)))
    .returning();
  if (!row) {
    res.status(404).json({ error: "Listing not found." });
    return;
  }
  const [bucket] = await db.select().from(bucketsTable).where(eq(bucketsTable.id, row.bucketId));
  const profile = await getProfile(memberId);
  res.json(
    EditListingResponse.parse({
      ...row,
      id: String(row.id),
      bucketName: bucket?.name ?? "",
      memberName: profile?.name ?? "",
      price: Number(row.price),
      createdAt: row.createdAt.toISOString(),
    }),
  );
});

router.delete("/collectors/listings/:id", async (req, res): Promise<void> => {
  const memberId = await requireProfile(req, res);
  if (!memberId) return;
  const params = DeleteListingParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const deleted = await db
    .delete(listingsTable)
    .where(and(eq(listingsTable.id, Number(params.data.id)), eq(listingsTable.memberId, memberId)))
    .returning({ id: listingsTable.id });
  if (!deleted.length) {
    res.status(404).json({ error: "Listing not found." });
    return;
  }
  res.json(DeleteListingResponse.parse({ success: true }));
});

router.get("/collectors/members", async (_req, res): Promise<void> => {
  res.json(GetMembersResponse.parse(await publicMemberRows()));
});

router.get("/collectors/members/:id", async (req, res): Promise<void> => {
  const params = GetMemberParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const profile = await getProfile(params.data.id);
  if (!profile || !profile.shareCollection) {
    res.status(404).json({ error: "Member not found." });
    return;
  }
  const [member] = (await publicMemberRows()).filter((row) => row.id === profile.id);
  res.json(
    GetMemberResponse.parse({
      member,
      shelf: await rowsForShelf(profile.id),
    }),
  );
});

router.get("/collectors/admin", async (req, res): Promise<void> => {
  const email = await getAdminEmail(req);
  if (!email) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Admin access is not configured for this account." });
    return;
  }
  const [members, [ownedCount], [wishlistCount], [listingCount]] = await Promise.all([
    db.select().from(collectorProfilesTable).orderBy(desc(collectorProfilesTable.joinedAt)),
    db.select({ value: count() }).from(bucketStatesTable).where(eq(bucketStatesTable.owned, true)),
    db.select({ value: count() }).from(bucketStatesTable).where(eq(bucketStatesTable.wishlisted, true)),
    db.select({ value: count() }).from(listingsTable),
  ]);
  res.json(
    GetAdminStatsResponse.parse({
      signups: members.length,
      ownedCount: ownedCount.value,
      wishlistCount: wishlistCount.value,
      listingCount: listingCount.value,
      members: members.map((profile) => ({
        ...profile,
        joinedAt: profile.joinedAt.toISOString(),
        isAdmin: isAdminEmail(profile.email),
      })),
    }),
  );
});

router.post("/collectors/admin/import", async (req, res): Promise<void> => {
  const email = await getAdminEmail(req);
  if (!email) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Admin access is not configured for this account." });
    return;
  }
  const parsed = ImportCatalogBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const cutoff = new Date();
  cutoff.setDate(cutoff.getDate() - 90);
  const cutoffDate = cutoff.toISOString().slice(0, 10);
  await db.transaction(async (tx) => {
    const optedInMembers = await tx
      .select({ id: collectorProfilesTable.id })
      .from(collectorProfilesTable)
      .where(eq(collectorProfilesTable.releaseEmails, true));
    for (const record of parsed.data.buckets) {
      const values = {
        id: String(record.id),
        name: record.name,
        year: record.year,
        releaseDate: record.releaseDate?.toISOString().slice(0, 10) ?? null,
        datePrecision: record.datePrecision ?? "unknown",
        destination: record.destination,
        park: record.park,
        notes: record.notes ?? "",
        verification: record.verification ?? null,
        characters: record.characters ?? EMPTY_BUCKETS.characters,
        seasons: record.seasons ?? EMPTY_BUCKETS.seasons,
        festivals: record.festivals ?? EMPTY_BUCKETS.festivals,
        owned: record.owned ?? false,
        imageUrl: record.imageUrl ?? null,
      };
      const [inserted] = await tx
        .insert(bucketsTable)
        .values(values)
        .onConflictDoNothing()
        .returning({ id: bucketsTable.id });
      if (!inserted) {
        await tx
          .update(bucketsTable)
          .set(values)
          .where(eq(bucketsTable.id, values.id));
        continue;
      }
      if (
        values.releaseDate &&
        values.releaseDate >= cutoffDate &&
        optedInMembers.length
      ) {
        await tx
          .insert(releaseAlertDeliveriesTable)
          .values(
            optedInMembers.map((member) => ({
              memberId: member.id,
              bucketId: values.id,
            })),
          )
          .onConflictDoNothing();
      }
    }
  });
  wakeReleaseAlertWorker();
  const [[bucketCount], [memberCount], [listingCount]] = await Promise.all([
    db.select({ value: count() }).from(bucketsTable),
    db.select({ value: count() }).from(collectorProfilesTable),
    db.select({ value: count() }).from(listingsTable),
  ]);
  res.json(
    ImportCatalogResponse.parse({
      catalogCount: bucketCount.value,
      targetCount: TARGET_BUCKET_COUNT,
      newCount: 0,
      memberCount: memberCount.value,
      listingCount: listingCount.value,
    }),
  );
});

export default router;

import { Router, type IRouter, type Request, type Response } from "express";
import { clerkClient } from "@clerk/express";
import { usZip } from "../lib/marketplaceShipping";
import { validateResellerItem } from "../lib/resellerListings";
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  lt,
  ne,
  or,
  sql,
} from "drizzle-orm";
import {
  bucketsTable,
  bucketMarketValuesTable,
  bucketRatingsTable,
  bucketStatesTable,
  collectorProfilesTable,
  db,
  listingsTable,
  listingWithdrawalsTable,
  printifyProductsTable,
  printifyVariantsTable,
  releaseAlertDeliveriesTable,
  catalogDesignHistoryTable,
} from "@workspace/db";
import {
  startReleaseAlertWorker,
  wakeReleaseAlertWorker,
} from "../lib/releaseAlerts";
import { isUpcomingRelease } from "../lib/upcomingReleases";
import { combineDesigns, DesignCombinationError, loadCatalogDesigns, seedPreviouslyConfirmedDesign } from "../lib/catalogDesignStore";
import { updateDesignState } from "../lib/catalogStateStore";
import { previewDesignSeparation, restoreCombinationFromHistory, separateDesign } from "../lib/catalogDesignSeparation";
import { PreviewDesignSeparationBody, PreviewDesignSeparationResponse, SeparateCatalogDesignBody, SeparateCatalogDesignResponse } from "@workspace/api-zod";
import { currentUserId, getAdminEmail, isAdminEmail } from "../lib/collectorAccess";
import { getAiRatingsForDesign } from "../lib/aiRatings";
import { saveCollectorProfile, TradingAgreementRequired } from "../lib/membershipEnrollment";
import { collectorRankings } from "../lib/collectorRankings";
import { saleAmounts } from "../lib/marketplacePolicy";
import { listingPhotoUrls, prepareListingPhotos, SELLER_PHOTO_RULE_STARTED_AT } from "../lib/listingPhotos";
import { claimGuestOrders } from "../lib/marketplaceGuestAccess";
import { withdrawalPeriod } from "../lib/listingWithdrawals";
import { enqueueWishlistListingAlerts, wishlistTransactionSql } from "../lib/wishlistListingAlerts";
import { publicListingText } from "../lib/publicListingText";
import { kickMemberNotifications } from "../lib/memberNotifications";
import { DeleteListingBody, GetListingWithdrawalReportResponse } from "@workspace/api-zod";
import {
  CreateListingBody,
  CreateListingResponse,
  DeleteListingParams,
  DeleteListingResponse,
  EditListingBody,
  EditListingParams,
  EditListingResponse,
  ReviewListingBody,
  GetAdminStatsResponse,
  GetBucketParams,
  GetBucketResponse,
  GetBucketsResponse,
  GetCollectorSummaryResponse,
  GetListingsResponse,
  GetMemberParams,
  GetMemberResponse,
  GetMembersResponse,
  GetCollectorRankingsResponse,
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
  CombineCatalogDesignsBody,
  CombineCatalogDesignsResponse,
  GetAdminDesignsResponse,
  GetDesignHistoryQueryParams,
  GetDesignHistoryResponse,
  RestoreDesignCombinationParams,
  RestoreDesignCombinationResponse,
} from "@workspace/api-zod";

const router: IRouter = Router();
let previousConfirmation: Promise<void> | undefined;
router.use("/collectors", async (_req, res, next) => {
  // Clerk can finish an unauthorized response before passing control onward.
  // Do not continue into route handlers that would attempt a second response.
  if (res.headersSent) return;
  // Seed data, never DDL. Retry after a failure rather than serving an ungrouped
  // catalog, and don't cache membership: other owner sessions can change it.
  previousConfirmation ??= seedPreviouslyConfirmedDesign().catch((error) => {
    previousConfirmation = undefined;
    throw error;
  });
  await previousConfirmation;
  next();
});
startReleaseAlertWorker();
const EMPTY_BUCKETS = {
  characters: [] as string[],
  seasons: [] as string[],
  festivals: [] as string[],
};

async function catalogSummary() {
  const { groupCatalogRecords } = await loadCatalogDesigns();
  const [records, [members], [listings]] = await Promise.all([
    db.select().from(bucketsTable),
    db.select({ value: count() }).from(collectorProfilesTable),
    db.select({ value: count() }).from(listingsTable),
  ]);
  const designs = groupCatalogRecords(records);
  return {
    catalogCount: designs.length,
    releaseCount: records.length,
    targetCount: designs.length,
    newCount: designs.filter((design) => design.isNew).length,
    memberCount: members.value,
    listingCount: listings.value,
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
  res.setHeader("Cache-Control", "private, no-store");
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

type BucketDesignSummary = {
  id: string;
  originalPrice?: string | null;
  rareFact?: string | null;
  behindBucketStory?: string | null;
  releases: Array<{ id: string; originalPrice?: string | null; rareFact?: string | null }>;
};

function summarizeRatings(values: Array<number | null | undefined>) {
  const usable = values.filter((value): value is number => value !== null && value !== undefined);
  return {
    average: usable.length
      ? Math.round((usable.reduce((sum, value) => sum + value, 0) / usable.length) * 10) / 10
      : null,
    count: usable.length,
  };
}

async function addDesignInsights<T extends BucketDesignSummary>(
  designs: T[],
  viewerId?: string,
  requestedReleaseId?: string,
) {
  const releaseIds = [...new Set(designs.flatMap((design) =>
    [design.id, ...design.releases.map((release) => release.id)],
  ))];
  if (!releaseIds.length) {
    return designs.map((design) => ({
      ...design,
      aiRatings: getAiRatingsForDesign(design.id, design.releases.map(release => release.id)),
      communityRatingAverage: null,
      communityRatingCount: 0,
      myRating: null,
      ratingBreakdown: {
        designAppeal: { average: null, count: 0 },
        overallAssessment: { average: null, count: 0 },
        rarityLimitedProduction: { average: null, count: 0 },
        interactiveFeatures: { average: null, count: 0 },
        collectorValuePotential: { average: null, count: 0 },
        overallRating: { average: null, count: 0 },
      },
      myRatings: {
        designAppeal: null,
        overallAssessment: null,
        rarityLimitedProduction: null,
        interactiveFeatures: null,
        collectorValuePotential: null,
        overallRating: null,
      },
      marketValue: null,
    }));
  }
  const [ratings, values] = await Promise.all([
    db.select().from(bucketRatingsTable).where(inArray(bucketRatingsTable.bucketId, releaseIds)),
    db.select().from(bucketMarketValuesTable).where(inArray(bucketMarketValuesTable.bucketId, releaseIds)),
  ]);

  return designs.map((design) => {
    const ids = new Set([design.id, ...design.releases.map((release) => release.id)]);
    const requestedRelease = design.releases.find(release => release.id === requestedReleaseId);
    const votesByMember = new Map<string, (typeof ratings)[number]>();
    for (const vote of ratings) {
      if (!ids.has(vote.bucketId)) continue;
      const current = votesByMember.get(vote.memberId);
      if (!current || vote.bucketId === design.id ||
        (current.bucketId !== design.id && vote.updatedAt > current.updatedAt)) {
        votesByMember.set(vote.memberId, vote);
      }
    }
    const votes = [...votesByMember.values()];
    const ratingBreakdown = {
      designAppeal: summarizeRatings(votes.map((vote) => vote.designAppeal)),
      overallAssessment: summarizeRatings(votes.map((vote) => vote.overallAssessment)),
      rarityLimitedProduction: summarizeRatings(votes.map((vote) => vote.rarityLimitedProduction)),
      interactiveFeatures: summarizeRatings(votes.map((vote) => vote.interactiveFeatures)),
      collectorValuePotential: summarizeRatings(votes.map((vote) => vote.collectorValuePotential)),
      overallRating: summarizeRatings(votes.map((vote) => vote.rating)),
    };
    const myVote = viewerId ? votesByMember.get(viewerId) : undefined;
    const candidates = values.filter((value) => ids.has(value.bucketId))
      .sort((left, right) =>
        Number(right.bucketId === requestedReleaseId) - Number(left.bucketId === requestedReleaseId) ||
        Number(right.bucketId === design.id) - Number(left.bucketId === design.id) ||
        right.asOf.localeCompare(left.asOf),
      );
    const value = candidates[0];
    return {
      ...design,
      originalPrice: requestedRelease && requestedRelease.id !== design.id
        ? requestedRelease.originalPrice ?? null
        : design.originalPrice ?? null,
      rareFact: requestedRelease && requestedRelease.id !== design.id
        ? requestedRelease.rareFact ?? null
        : design.rareFact ?? null,
      aiRatings: getAiRatingsForDesign(design.id, design.releases.map(release => release.id), requestedReleaseId),
      communityRatingAverage: ratingBreakdown.overallRating.average,
      communityRatingCount: ratingBreakdown.overallRating.count,
      myRating: myVote?.rating ?? null,
      ratingBreakdown,
      myRatings: {
        designAppeal: myVote?.designAppeal ?? null,
        overallAssessment: myVote?.overallAssessment ?? null,
        rarityLimitedProduction: myVote?.rarityLimitedProduction ?? null,
        interactiveFeatures: myVote?.interactiveFeatures ?? null,
        collectorValuePotential: myVote?.collectorValuePotential ?? null,
        overallRating: myVote?.rating ?? null,
      },
      marketValue: value ? {
        low: Number(value.low),
        high: Number(value.high),
        currency: value.currency,
        sourceName: value.sourceName,
        sourceUrl: value.sourceUrl,
        method: value.method,
        observedSales: value.observedSales,
        asOf: value.asOf,
      } : null,
    };
  });
}

/** Printify display data (mockup image + size list) for the given listings,
 * keyed by listing id. Only print-on-demand listings have rows in these
 * tables; every other listing is absent from the map. */
async function printifyListingData(listingIds: number[]) {
  const data = new Map<number, { imageUrl: string; sizes: string[] }>();
  if (!listingIds.length) return data;
  const products = await db.select().from(printifyProductsTable)
    .where(inArray(printifyProductsTable.listingId, listingIds));
  if (!products.length) return data;
  const variants = await db.select().from(printifyVariantsTable)
    .where(inArray(printifyVariantsTable.listingId, listingIds))
    .orderBy(asc(printifyVariantsTable.sort), asc(printifyVariantsTable.size));
  for (const product of products) {
    data.set(product.listingId, {
      imageUrl: product.imageUrl,
      sizes: variants.filter(variant => variant.listingId === product.listingId).map(variant => variant.size),
    });
  }
  return data;
}

async function rowsForShelf(memberId: string, includePrivateDetails = false, viewerId?: string) {
  const { selectedDesignIds, groupCatalogRecords, canonicalDesignId } = await loadCatalogDesigns();
  const states = await db
    .select()
    .from(bucketStatesTable)
    .where(eq(bucketStatesTable.memberId, memberId));
  const ownedIds = selectedDesignIds(states, "owned");
  const wishlistIds = selectedDesignIds(states, "wishlisted");
  const [catalogRows, listingRows] = await Promise.all([
    db.select().from(bucketsTable),
    db
      .select({
        id: listingsTable.id,
        bucketId: listingsTable.bucketId,
        bucketName: sql<string>`coalesce(${listingsTable.itemTitle}, ${bucketsTable.name})`,
        productCategory: listingsTable.productCategory,
        saleUnit: listingsTable.saleUnit,
        itemCount: listingsTable.itemCount,
        itemTitle: listingsTable.itemTitle,
        listingTitle: listingsTable.listingTitle,
        catalogImageUrl: bucketsTable.imageUrl,
        photoSource: listingsTable.photoSource,
        photoIds: listingsTable.photoIds,
        fulfillmentType: listingsTable.fulfillmentType,
        memberId: listingsTable.memberId,
        memberName: collectorProfilesTable.name,
        type: listingsTable.type,
        price: listingsTable.price,
        shippingPrice: listingsTable.shippingPrice,
        status: listingsTable.status,
        reviewStatus: listingsTable.reviewStatus,
        reviewNote: listingsTable.reviewNote,
        reviewVersion: listingsTable.reviewVersion,
        condition: listingsTable.condition,
        notes: listingsTable.notes,
        createdAt: listingsTable.createdAt,
      })
      .from(listingsTable)
      .leftJoin(bucketsTable, eq(listingsTable.bucketId, bucketsTable.id))
      .innerJoin(
        collectorProfilesTable,
        eq(listingsTable.memberId, collectorProfilesTable.id),
      )
      .where(and(eq(listingsTable.memberId, memberId), viewerId === memberId ? undefined :
        and(eq(listingsTable.reviewStatus, "approved"), eq(listingsTable.status, "listed"))))
      .orderBy(desc(listingsTable.createdAt)),
  ]);
  const designs = await addDesignInsights(groupCatalogRecords(catalogRows), viewerId);
  const owned = designs.filter((design) => ownedIds.has(design.id));
  const printifyData = await printifyListingData(listingRows.map((listing) => listing.id));
  return {
    owned: includePrivateDetails ? owned.map((design) => {
      const ids = new Set([design.id, ...design.releases.map((release) => release.id)]);
      const hasDetails = (state: typeof states[number]) =>
        state.purchasePrice !== null || state.purchaseLocation !== null || state.memory !== null;
      const detail = states.find((state) => state.bucketId === design.id && hasDetails(state)) ??
        states.find((state) => ids.has(state.bucketId) && hasDetails(state));
      return {
        ...design,
        purchasePrice: detail?.purchasePrice == null ? null : Number(detail.purchasePrice),
        purchaseLocation: detail?.purchaseLocation ?? null,
        memory: detail?.memory ?? null,
      };
    }) : owned,
    wishlist: designs.filter((design) => wishlistIds.has(design.id)),
    listings: listingRows.map((listing) => ({
      ...listing,
      listingTitle: viewerId === memberId ? listing.listingTitle : null,
      reviewNote: includePrivateDetails ? listing.reviewNote : "",
      photoUrls: printifyData.get(listing.id) ? [printifyData.get(listing.id)!.imageUrl] : listingPhotoUrls(listing),
      sizes: printifyData.get(listing.id)?.sizes ?? [],
      bucketId: listing.bucketId ? canonicalDesignId(listing.bucketId) : `item-${listing.id}`,
      id: String(listing.id),
      price: Number(listing.price),
      shippingPrice: Number(listing.shippingPrice ?? 0),
      createdAt: listing.createdAt.toISOString(),
    })),
  };
}

async function publicMemberRows() {
  const { selectedDesignIds } = await loadCatalogDesigns();
  const profiles = await db
    .select()
    .from(collectorProfilesTable)
    .orderBy(asc(collectorProfilesTable.name));
  const states = await db.select().from(bucketStatesTable);
  const listings = await db.select({ memberId: listingsTable.memberId }).from(listingsTable)
    .where(and(eq(listingsTable.reviewStatus, "approved"), eq(listingsTable.status, "listed")));
  return profiles.map((profile) => {
    const memberStates = states.filter((state) => state.memberId === profile.id);
    return {
      id: profile.id,
      name: profile.name,
      ownedCount: selectedDesignIds(memberStates, "owned").size,
      wishlistCount: !profile.wishlistPrivate
        ? selectedDesignIds(memberStates, "wishlisted").size
        : null,
      shareCollection: profile.shareCollection,
      wishlistPrivate: profile.wishlistPrivate,
      listingCount: listings.filter((listing) => listing.memberId === profile.id).length,
      email: profile.showContact ? profile.email : null,
      phone: profile.showContact ? profile.phone : null,
    };
  });
}

router.get("/collectors/summary", async (req, res): Promise<void> => {
  if (!(await requireProfile(req, res))) return;
  res.json(GetCollectorSummaryResponse.parse(await catalogSummary()));
});

router.get("/collectors/buckets", async (req, res): Promise<void> => {
  const memberId = await requireProfile(req, res);
  if (!memberId) return;
  const { groupCatalogRecords } = await loadCatalogDesigns();
  const rows = await db.select().from(bucketsTable).orderBy(desc(bucketsTable.year));
  res.json(GetBucketsResponse.parse(await addDesignInsights(groupCatalogRecords(rows), memberId)));
});

router.get("/collectors/buckets/:id", async (req, res): Promise<void> => {
  const memberId = await requireProfile(req, res);
  if (!memberId) return;
  const { groupCatalogRecords, designReleaseIds } = await loadCatalogDesigns();
  const params = GetBucketParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const rows = await db
    .select()
    .from(bucketsTable)
    .where(inArray(bucketsTable.id, [...designReleaseIds(params.data.id)]));
  const [bucket] = await addDesignInsights(groupCatalogRecords(rows), memberId, params.data.id);
  if (!bucket) {
    res.status(404).json({ error: "Bucket not found." });
    return;
  }
  res.json(GetBucketResponse.parse(bucket));
});

router.get("/collectors/releases", async (req, res): Promise<void> => {
  const memberId = await requireProfile(req, res);
  if (!memberId) return;
  const { upcomingDesigns } = await loadCatalogDesigns();
  const rows = await db
    .select()
    .from(bucketsTable)
    .orderBy(asc(bucketsTable.releaseDate), asc(bucketsTable.id));
  res.json(GetReleasesResponse.parse(await addDesignInsights(upcomingDesigns(rows), memberId)));
});

router.get("/collectors/me", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control","private, no-store");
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
  res.setHeader("Cache-Control","private, no-store");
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
  try {
    await saveCollectorProfile({
      id,
      name: parsed.data.name,
      phone: parsed.data.phone,
      email,
      memberType: parsed.data.memberType,
      shareCollection: parsed.data.shareCollection,
      wishlistPrivate: parsed.data.wishlistPrivate,
      showContact: parsed.data.showContact,
      releaseEmails: parsed.data.releaseEmails,
      tradingPolicyAccepted: parsed.data.tradingPolicyAccepted,
      tradingPolicyVersion: parsed.data.tradingPolicyVersion,
      tradingPolicySignature: parsed.data.tradingPolicySignature,
      acceptedPolicyIds: parsed.data.acceptedPolicyIds,
      referralCode: parsed.data.referralCode,
    });
    if (user.primaryEmailAddress?.verification?.status === "verified") {
      await claimGuestOrders(id, email);
    }
  } catch (error) {
    if (error instanceof TradingAgreementRequired) {
      res.status(400).json({ error: error.message });
      return;
    }
    throw error;
  }
  const profile = (await getProfile(id))!;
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
  res.json(GetMyShelfResponse.parse(await rowsForShelf(id, true, id)));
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
  const found = await updateDesignState(memberId, params.data.id, parsed.data);
  if (!found) {
    res.status(404).json({ error: "Bucket not found." });
    return;
  }
  res.json(UpdateBucketStateResponse.parse({ success: true }));
});

router.get("/collectors/listings", async (req, res): Promise<void> => {
  const viewerId = await requireProfile(req, res);
  if (!viewerId) return;
  const owner = isAdminEmail((await getProfile(viewerId))?.email ?? "") && Boolean(await getAdminEmail(req));
  const { canonicalDesignId } = await loadCatalogDesigns();
  const rows = await db
    .select({
      id: listingsTable.id,
      bucketId: listingsTable.bucketId,
      bucketName: sql<string>`coalesce(${listingsTable.itemTitle}, ${bucketsTable.name})`,
      park: listingsTable.park,
      productCategory: listingsTable.productCategory,
      saleUnit: listingsTable.saleUnit,
      itemCount: listingsTable.itemCount,
      itemTitle: listingsTable.itemTitle,
      listingTitle: listingsTable.listingTitle,
      referenceItemId: listingsTable.referenceItemId,
      viewCount: sql<number>`(SELECT count(*)::int FROM marketplace_listing_views v WHERE v.listing_id=${listingsTable.id})`,
      isFavorited: sql<boolean>`EXISTS(SELECT 1 FROM marketplace_listing_favorites f
        WHERE f.listing_id=${listingsTable.id} AND f.member_id=${viewerId})`,
      catalogImageUrl: bucketsTable.imageUrl,
      photoSource: listingsTable.photoSource,
      photoIds: listingsTable.photoIds,
      fulfillmentType: listingsTable.fulfillmentType,
      memberId: listingsTable.memberId,
      memberName: collectorProfilesTable.name,
      type: listingsTable.type,
      price: listingsTable.price,
      shippingPrice: listingsTable.shippingPrice,
      sellerZip: listingsTable.sellerZip,
      packageWeightOz: listingsTable.packageWeightOz,
      status: listingsTable.status,
      reviewStatus: listingsTable.reviewStatus,
      reviewNote: listingsTable.reviewNote,
      reviewVersion: listingsTable.reviewVersion,
      quantityAvailable: listingsTable.quantityAvailable,
      bundleEligible: listingsTable.bundleEligible,
      inventoryVersion: listingsTable.inventoryVersion,
      condition: listingsTable.condition,
      notes: listingsTable.notes,
      createdAt: listingsTable.createdAt,
    })
    .from(listingsTable)
    .leftJoin(bucketsTable, eq(listingsTable.bucketId, bucketsTable.id))
    .innerJoin(collectorProfilesTable, eq(listingsTable.memberId, collectorProfilesTable.id))
    .where(owner ? undefined : or(
      eq(listingsTable.memberId, viewerId),
      and(
        eq(listingsTable.reviewStatus, "approved"),
        eq(listingsTable.status, "listed"),
        sql`${listingsTable.createdAt} < ${SELLER_PHOTO_RULE_STARTED_AT}`,
      ),
      and(
        eq(listingsTable.reviewStatus, "approved"),
        eq(listingsTable.status, "listed"),
        eq(listingsTable.photoSource, "upload"),
        sql`jsonb_array_length(coalesce(${listingsTable.photoIds}, '[]'::jsonb)) > 0`,
      ),
      and(
        eq(listingsTable.reviewStatus, "approved"),
        eq(listingsTable.status, "listed"),
        eq(listingsTable.fulfillmentType, "printify"),
        sql`EXISTS(SELECT 1 FROM printify_products pp WHERE pp.listing_id=${listingsTable.id})`,
      ),
    ))
    .orderBy(desc(listingsTable.createdAt));
  const printifyData = await printifyListingData(rows.map((row) => row.id));
  res.json(
    GetListingsResponse.parse(
      rows.map((row) => ({
        ...row,
        bucketName: row.itemTitle && row.memberId !== viewerId && !owner ? publicListingText(row.itemTitle) : row.bucketName,
        itemTitle: row.itemTitle && row.memberId !== viewerId && !owner ? publicListingText(row.itemTitle) : row.itemTitle,
        listingTitle: row.memberId === viewerId || owner
          ? row.listingTitle
          : row.status === "listed" && row.reviewStatus === "approved" && row.listingTitle
            ? publicListingText(row.listingTitle)
            : null,
        condition: row.memberId === viewerId || owner ? row.condition : publicListingText(row.condition),
        notes: row.memberId === viewerId || owner ? row.notes : publicListingText(row.notes),
        quantityAvailable:row.status==="listed"?row.quantityAvailable:0,
        photoUrls: printifyData.get(row.id) ? [printifyData.get(row.id)!.imageUrl] : listingPhotoUrls({ ...row, createdAt: row.createdAt }),
        sizes: printifyData.get(row.id)?.sizes ?? [],
        bucketId: row.bucketId ? canonicalDesignId(row.bucketId) : `item-${row.id}`,
        id: String(row.id),
        price: Number(row.price),
        shippingPrice: Number(row.shippingPrice ?? 0),
        reviewNote: row.memberId === viewerId || owner ? row.reviewNote : "",
        sellerZip: row.memberId === viewerId || (row.status === "listed" && row.reviewStatus === "approved")
          ? row.sellerZip : undefined,
        packageWeightOz: row.memberId === viewerId && row.packageWeightOz != null ? Number(row.packageWeightOz) : undefined,
        createdAt: row.createdAt.toISOString(),
      })),
    ),
  );
});

router.post("/collectors/listings", async (req, res): Promise<void> => {
  const { canonicalDesignId, designReleaseIds } = await loadCatalogDesigns();
  const memberId = await requireProfile(req, res);
  if (!memberId) return;
  const parsed = CreateListingBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (parsed.data.type !== "trade") {
    try {
      saleAmounts(parsed.data.price, 0, parsed.data);
      if (!parsed.data.sellerZip) throw new Error("Enter your ship-from ZIP. Shipping is calculated for the buyer at checkout.");
      usZip(parsed.data.sellerZip);
    }
    catch (error) { res.status(400).json({ error: (error as Error).message }); return; }
  }
  const profile = await getProfile(memberId);
  let item: ReturnType<typeof validateResellerItem>;
  try { item = validateResellerItem(parsed.data, profile?.memberType); }
  catch (error) { res.status(400).json({ error: (error as Error).message }); return; }
  const [bucket] = item.productCategory === "bucket" && parsed.data.bucketId ? await db
    .select()
    .from(bucketsTable)
    .where(inArray(bucketsTable.id, [...designReleaseIds(parsed.data.bucketId)]))
    .limit(1) : [];
  if (item.productCategory === "bucket" && parsed.data.bucketId && !bucket) {
    res.status(404).json({ error: "Bucket not found." });
    return;
  }
  if (!profile) {
    res.status(403).json({ error: "Complete your collector profile first." });
    return;
  }
  let photoIds: string[];
  try {
    photoIds = await prepareListingPhotos(memberId, parsed.data.photoSource, parsed.data.photoIds);
  } catch (error) {
    res.status(400).json({ error: (error as Error).message }); return;
  }
  const [listing] = await db
    .insert(listingsTable)
    .values({ ...parsed.data, listingTitle: parsed.data.listingTitle?.trim() || null, ...item, inventoryVersion:1, reviewStatus: "pending", photoIds, bucketId: bucket?.id ?? null, price: String(parsed.data.price), shippingPrice: "0",
      sellerZip: parsed.data.sellerZip ? usZip(parsed.data.sellerZip) : null,
      packageWeightOz: parsed.data.packageWeightOz == null ? null : String(parsed.data.packageWeightOz), memberId })
    .returning();
  res.status(201).json(
    CreateListingResponse.parse({
      ...listing,
      photoUrls: listingPhotoUrls(listing),
      bucketId: listing.bucketId ? canonicalDesignId(listing.bucketId) : `item-${listing.id}`,
      id: String(listing.id),
      bucketName: item.itemTitle ?? bucket?.name ?? "",
      memberName: profile.name,
      price: Number(listing.price),
      shippingPrice: Number(listing.shippingPrice ?? 0),
      packageWeightOz: listing.packageWeightOz == null ? null : Number(listing.packageWeightOz),
      createdAt: listing.createdAt.toISOString(),
    }),
  );
});

router.put("/collectors/listings/:id", async (req, res): Promise<void> => {
  const { canonicalDesignId } = await loadCatalogDesigns();
  const memberId = await requireProfile(req, res);
  if (!memberId) return;
  const params = EditListingParams.safeParse(req.params);
  const parsed = EditListingBody.safeParse(req.body);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const listingId = Number(params.data.id);
  if (!Number.isSafeInteger(listingId) || listingId < 1 || listingId > 2_147_483_647) {
    res.status(400).json({ error: "Invalid listing ID." });
    return;
  }
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (parsed.data.type !== "trade") {
    try {
      saleAmounts(parsed.data.price, 0, parsed.data);
      if (!parsed.data.sellerZip) throw new Error("Enter your ship-from ZIP. Shipping is calculated for the buyer at checkout.");
      usZip(parsed.data.sellerZip);
    }
    catch (error) { res.status(400).json({ error: (error as Error).message }); return; }
  }
  const profile = await getProfile(memberId);
  let item: ReturnType<typeof validateResellerItem>;
  try { item = validateResellerItem(parsed.data, profile?.memberType); }
  catch (error) { res.status(400).json({ error: (error as Error).message }); return; }
  const [bucket] = item.productCategory === "bucket" && parsed.data.bucketId ? await db
    .select()
    .from(bucketsTable)
    .where(eq(bucketsTable.id, parsed.data.bucketId))
    .limit(1) : [];
  if (item.productCategory === "bucket" && parsed.data.bucketId && !bucket) {
    res.status(404).json({ error: "Bucket not found." });
    return;
  }
  const [editable] = await db.select({ id: listingsTable.id,inventoryVersion:listingsTable.inventoryVersion }).from(listingsTable)
    .where(and(eq(listingsTable.id, listingId), eq(listingsTable.memberId, memberId), eq(listingsTable.status, "listed")));
  if (!editable) { res.status(404).json({ error: "Listing not found." }); return; }
  let photoIds: string[];
  try {
    photoIds = await prepareListingPhotos(memberId, parsed.data.photoSource, parsed.data.photoIds);
  } catch (error) {
    res.status(400).json({ error: (error as Error).message }); return;
  }
  const [row] = await db
    .update(listingsTable)
    .set({ ...parsed.data, listingTitle: parsed.data.listingTitle?.trim() || null, ...item, reviewStatus: "pending", reviewNote: "", reviewedAt: null, reviewedBy: null,
      inventoryVersion:sql`${listingsTable.inventoryVersion}+1`,
      reviewVersion: sql`${listingsTable.reviewVersion} + 1`,
      bucketId: bucket?.id ?? null, photoIds, price: String(parsed.data.price), shippingPrice: "0",
      sellerZip: parsed.data.sellerZip ? usZip(parsed.data.sellerZip) : null,
      packageWeightOz: parsed.data.packageWeightOz == null ? null : String(parsed.data.packageWeightOz) })
    .where(and(eq(listingsTable.id, listingId), eq(listingsTable.memberId, memberId), eq(listingsTable.status, "listed"),
      eq(listingsTable.inventoryVersion,parsed.data.inventoryVersion??editable.inventoryVersion),
      sql`NOT EXISTS(SELECT 1 FROM marketplace_orders o WHERE o.state NOT IN('canceled','refunded','released')
        AND (o.listing_id=${listingsTable.id} OR EXISTS(SELECT 1 FROM jsonb_array_elements(o.bundle_items) i
          WHERE (i->>'listingId')::int=${listingsTable.id})))`))
    .returning();
  if (!row) {
    res.status(409).json({ error: "This listing's stock changed or it has an order in progress. Refresh and finish existing orders before editing." });
    return;
  }
  res.json(
    EditListingResponse.parse({
      ...row,
      photoUrls: listingPhotoUrls(row),
      bucketId: row.bucketId ? canonicalDesignId(row.bucketId) : `item-${row.id}`,
      id: String(row.id),
      bucketName: item.itemTitle ?? bucket?.name ?? "",
      memberName: profile?.name ?? "",
      price: Number(row.price),
      shippingPrice: Number(row.shippingPrice ?? 0),
      packageWeightOz: row.packageWeightOz == null ? null : Number(row.packageWeightOz),
      createdAt: row.createdAt.toISOString(),
    }),
  );
});

router.post("/collectors/admin/listings/:id/review", async (req, res): Promise<void> => {
  if (!(await getAdminEmail(req))) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." }); return;
  }
  const parsed = ReviewListingBody.safeParse(req.body);
  const id = Number(req.params.id);
  if (!parsed.success || !Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647) {
    res.status(400).json({ error: "Choose approve or reject and provide the current listing version." }); return;
  }
  const updated=await db.transaction(async tx=>{
    const [listing]=await tx.update(listingsTable).set({
      reviewStatus:parsed.data.decision==="approve"?"approved":"rejected",
      reviewNote:parsed.data.note?.trim()??"",reviewedAt:new Date(),reviewedBy:currentUserId(req),
    }).where(and(eq(listingsTable.id,id),eq(listingsTable.status,"listed"),
      eq(listingsTable.reviewStatus,"pending"),eq(listingsTable.reviewVersion,parsed.data.version)))
      .returning({id:listingsTable.id});
    if(listing && parsed.data.decision==="approve") {
      const designs=await loadCatalogDesigns(tx);
      await enqueueWishlistListingAlerts(wishlistTransactionSql(statement=>tx.execute(statement)),id,key=>[...designs.designReleaseIds(key)]);
    }
    return !!listing;
  });
  if (!updated) {
    res.status(409).json({ error: "This listing changed, was reviewed, or is no longer available. Refresh before reviewing it." }); return;
  }
  if(parsed.data.decision==="approve") kickMemberNotifications();
  res.json({ success: true });
});

router.delete("/collectors/listings/:id", async (req, res): Promise<void> => {
  const memberId = await requireProfile(req, res);
  if (!memberId) return;
  const params = DeleteListingParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const id = Number(params.data.id);
  const input = DeleteListingBody.safeParse(req.body);
  if (!Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647 || !input.success) {
    res.status(400).json({ error: "Choose whether to cancel or delete the listing and provide a valid reason." }); return;
  }
  const note = input.data.note?.trim() ?? "";
  if (input.data.reason === "other" && !note) {
    res.status(400).json({ error: "Please explain your reason when selecting Other." }); return;
  }
  const deleted = await db.transaction(async tx => {
    // Serialize with checkout, which locks this same row before reserving it.
    // An already reserved/paid listing must use its order workflow, never this path.
    const [row] = await tx.select({
      id: listingsTable.id,
      memberName: collectorProfilesTable.name,
      itemName: sql<string>`coalesce(${listingsTable.itemTitle}, ${bucketsTable.name}, 'Catalog item')`,
    }).from(listingsTable)
      .innerJoin(collectorProfilesTable, eq(collectorProfilesTable.id, listingsTable.memberId))
      .leftJoin(bucketsTable, eq(bucketsTable.id, listingsTable.bucketId))
      .where(and(eq(listingsTable.id, id), eq(listingsTable.memberId, memberId), eq(listingsTable.status, "listed")))
      .for("update", { of: listingsTable });
    if (!row) return false;
    const active=await tx.execute(sql`SELECT 1 FROM marketplace_orders o WHERE o.state NOT IN('canceled','refunded','released')
      AND (o.listing_id=${id} OR EXISTS(SELECT 1 FROM jsonb_array_elements(o.bundle_items) i WHERE (i->>'listingId')::int=${id})) LIMIT 1`);
    if (active.rows.length) return "active-order";
    await tx.insert(listingWithdrawalsTable).values({
      listingId: row.id, memberId, memberName: row.memberName, itemName: row.itemName,
      action: input.data.action, reason: input.data.reason, note,
    });
    await tx.delete(listingsTable).where(eq(listingsTable.id, row.id));
    return true;
  });
  if (deleted==="active-order") {
    res.status(409).json({error:"Finish this listing's existing orders before canceling or deleting its remaining stock."});return;
  }
  if (!deleted) {
    res.status(404).json({ error: "Listing not found." });
    return;
  }
  res.json(DeleteListingResponse.parse({ success: true }));
});

router.get("/collectors/admin/listing-withdrawals", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!await getAdminEmail(req)) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." }); return;
  }
  if (typeof req.query.year !== "string" || !/^\d{4}$/.test(req.query.year) ||
      (req.query.quarter !== undefined && (typeof req.query.quarter !== "string" || !/^[1-4]$/.test(req.query.quarter)))) {
    res.status(400).json({ error: "Choose a valid year and quarter, or the full year." }); return;
  }
  const year = Number(req.query.year);
  const quarter = req.query.quarter === undefined ? undefined : Number(req.query.quarter);
  let period: ReturnType<typeof withdrawalPeriod>;
  try { period = withdrawalPeriod(year, quarter); }
  catch (error) { res.status(400).json({ error: (error as Error).message }); return; }
  const records = await db.select().from(listingWithdrawalsTable)
    .where(and(sql`${listingWithdrawalsTable.removedAt} >= ${period.start}`, lt(listingWithdrawalsTable.removedAt, period.end)))
    .orderBy(desc(listingWithdrawalsTable.removedAt), desc(listingWithdrawalsTable.id));
  res.json(GetListingWithdrawalReportResponse.parse({
    year, quarter: quarter ?? null, timezone: "UTC",
    records: records.map(record => ({ ...record, removedAt: record.removedAt.toISOString() })),
  }));
});

router.get("/collectors/members", async (req, res): Promise<void> => {
  if (!(await requireProfile(req, res))) return;
  res.json(GetMembersResponse.parse(await publicMemberRows()));
});

router.get("/collectors/rankings", async (req, res): Promise<void> => {
  const viewer = await requireProfile(req, res);
  if (!viewer) return;
  const [{ selectedDesignIds, groupCatalogRecords }, profiles, catalogRows] = await Promise.all([
    loadCatalogDesigns(),
    db.select({
      id: collectorProfilesTable.id,
      name: collectorProfilesTable.name,
      shareCollection: collectorProfilesTable.shareCollection,
    }).from(collectorProfilesTable).where(or(
      eq(collectorProfilesTable.shareCollection, true),
      eq(collectorProfilesTable.id, viewer),
    )),
    db.select().from(bucketsTable),
  ]);
  const states = await db.select().from(bucketStatesTable)
    .where(inArray(bucketStatesTable.memberId, profiles.map(profile => profile.id)));
  const members = profiles.map(profile => ({
    ...profile,
    ownedCount: selectedDesignIds(states.filter(state => state.memberId === profile.id), "owned").size,
  }));
  res.json(GetCollectorRankingsResponse.parse(
    collectorRankings(members, viewer, groupCatalogRecords(catalogRows).length),
  ));
});

router.get("/collectors/members/:id", async (req, res): Promise<void> => {
  const viewer = await requireProfile(req, res);
  if (!viewer) return;
  const params = GetMemberParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: params.error.message });
    return;
  }
  const profile = await getProfile(params.data.id);
  if (!profile) {
    res.status(404).json({ error: "Member not found." });
    return;
  }
  const [member] = (await publicMemberRows()).filter((row) => row.id === profile.id);
  const shelf = await rowsForShelf(profile.id);
  res.json(
    GetMemberResponse.parse({
      member,
      shelf: {
        ...shelf,
        owned: profile.shareCollection || viewer === profile.id ? shelf.owned : [],
        wishlist: !profile.wishlistPrivate || viewer === profile.id ? shelf.wishlist : [],
      },
    }),
  );
});

router.get("/collectors/admin", async (req, res): Promise<void> => {
  const email = await getAdminEmail(req);
  if (!email) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Admin access is not configured for this account." });
    return;
  }
  const { canonicalDesignId } = await loadCatalogDesigns();
  const [members, states, [listingCount]] = await Promise.all([
    db.select().from(collectorProfilesTable).orderBy(desc(collectorProfilesTable.joinedAt)),
    db.select().from(bucketStatesTable),
    db.select({ value: count() }).from(listingsTable),
  ]);
  res.json(
    GetAdminStatsResponse.parse({
      signups: members.length,
      ownedCount: new Set(states.filter((state) => state.owned).map((state) => JSON.stringify([state.memberId, canonicalDesignId(state.bucketId)]))).size,
      wishlistCount: new Set(states.filter((state) => state.wishlisted).map((state) => JSON.stringify([state.memberId, canonicalDesignId(state.bucketId)]))).size,
      listingCount: listingCount.value,
      members: members.map((profile) => ({
        ...profile,
        joinedAt: profile.joinedAt.toISOString(),
        isAdmin: isAdminEmail(profile.email),
      })),
    }),
  );
});

router.get("/collectors/admin/design-history", async (req, res): Promise<void> => {
  if (!await getAdminEmail(req)) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." });
    return;
  }
  res.setHeader("Cache-Control", "private, no-store");
  const parsed = GetDesignHistoryQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid history cursor." });
    return;
  }
  const rows = await db.select().from(catalogDesignHistoryTable)
    .where(parsed.data.beforeId ? lt(catalogDesignHistoryTable.id, parsed.data.beforeId) : undefined)
    .orderBy(desc(catalogDesignHistoryTable.id)).limit(26);
  res.json(GetDesignHistoryResponse.parse({
    entries: rows.slice(0, 25).map((row) => ({ ...row, confirmedAt: row.confirmedAt.toISOString() })),
    hasMore: rows.length > 25,
  }));
});

router.post("/collectors/admin/design-history/:id/restore", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!await getAdminEmail(req)) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." });
    return;
  }
  const parsed = RestoreDesignCombinationParams.safeParse(req.params);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid design history entry." });
    return;
  }
  try {
    const designs = await restoreCombinationFromHistory(parsed.data.id, currentUserId(req)!);
    res.json(RestoreDesignCombinationResponse.parse(designs));
  } catch (error) {
    if (!(error instanceof DesignCombinationError)) throw error;
    res.status(error.status).json({ error: error.message });
  }
});

router.get("/collectors/admin/designs", async (req, res): Promise<void> => {
  if (!await getAdminEmail(req)) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." });
    return;
  }
  const { groupCatalogRecords } = await loadCatalogDesigns();
  const records = await db.select().from(bucketsTable).orderBy(desc(bucketsTable.year), asc(bucketsTable.id));
  res.json(GetAdminDesignsResponse.parse(groupCatalogRecords(records).map((design) => ({
    ...design,
    aiRatings: getAiRatingsForDesign(design.id, design.releases.map(release => release.id)),
  }))));
});

function addSeparationAiRatings<T extends { id: string; releases: Array<{ id: string }> }>(designs: T[]) {
  return designs.map((design) => ({
    ...design,
    aiRatings: getAiRatingsForDesign(design.id, design.releases.map((release) => release.id)),
  }));
}

router.post("/collectors/admin/designs", async (req, res): Promise<void> => {
  if (!await getAdminEmail(req)) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." });
    return;
  }
  const parsed = CombineCatalogDesignsBody.safeParse(req.body);
  if (!parsed.success || parsed.data.confirmedIdentical !== true) {
    res.status(400).json({ error: "Review the releases and explicitly confirm they are the same physical design." });
    return;
  }
  try {
    const design = await combineDesigns(parsed.data, currentUserId(req)!);
    res.json(CombineCatalogDesignsResponse.parse({
      ...design,
      aiRatings: getAiRatingsForDesign(design.id, design.releases.map(release => release.id)),
    }));
  } catch (error) {
    if (!(error instanceof DesignCombinationError)) throw error;
    res.status(error.status).json({ error: error.message });
  }
});

router.post("/collectors/admin/designs/separation-preview", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!await getAdminEmail(req)) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." });
    return;
  }
  const parsed = PreviewDesignSeparationBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Review every release and choose valid resulting groups." });
    return;
  }
  try {
    const preview = await previewDesignSeparation(parsed.data);
    res.json(PreviewDesignSeparationResponse.parse({
      ...preview,
      designs: addSeparationAiRatings(preview.designs),
    }));
  } catch (error) {
    if (!(error instanceof DesignCombinationError)) throw error;
    res.status(error.status).json({ error: error.message });
  }
});

router.post("/collectors/admin/designs/separate", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!await getAdminEmail(req)) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." });
    return;
  }
  const parsed = SeparateCatalogDesignBody.safeParse(req.body);
  if (!parsed.success || parsed.data.confirmed !== true) {
    res.status(400).json({ error: "Explicitly confirm the reviewed groups and how collector choices carry forward." });
    return;
  }
  try {
    const designs = await separateDesign(parsed.data, currentUserId(req)!);
    res.json(SeparateCatalogDesignResponse.parse(addSeparationAiRatings(designs)));
  } catch (error) {
    if (!(error instanceof DesignCombinationError)) throw error;
    res.status(error.status).json({ error: error.message });
  }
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
  let queuedReleaseAlerts = false;
  // Imported file content is not evidence of a new physical design. The
  // owner must explicitly review these IDs separately from catalog data.
  const confirmedNewDesignReleaseIds = new Set(parsed.data.confirmedNewDesignReleaseIds ?? []);
  await db.transaction(async (tx) => {
    const existingBuckets = await tx.select({
      id: bucketsTable.id,
      name: bucketsTable.name,
    }).from(bucketsTable);
    const existingBucketIds = new Set(
      existingBuckets.map((bucket) => bucket.id),
    );
    const existingBucketNames = new Set(
      existingBuckets.map((bucket) => bucket.name),
    );
    const insertedBucketIds = new Set<string>();
    const optedInMembers = await tx
      .select({ id: collectorProfilesTable.id })
      .from(collectorProfilesTable)
      .where(and(
        eq(collectorProfilesTable.releaseEmails, true),
        ne(collectorProfilesTable.email, ""),
      ));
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
        ...(record.originalPrice !== undefined ? { originalPrice: record.originalPrice } : {}),
        ...(record.rareFact !== undefined ? { rareFact: record.rareFact } : {}),
        ...(record.behindBucketStory !== undefined ? { behindBucketStory: record.behindBucketStory } : {}),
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
      insertedBucketIds.add(values.id);
    }
    await seedPreviouslyConfirmedDesign(tx);
    if (optedInMembers.length && insertedBucketIds.size) {
      const records = await tx.select().from(bucketsTable);
      const { groupCatalogRecords } = await loadCatalogDesigns(tx);
      const newUpcomingDesigns = groupCatalogRecords(records)
        .filter((design) =>
          design.releases.some((release) =>
            insertedBucketIds.has(release.id) &&
            confirmedNewDesignReleaseIds.has(release.id) &&
            isUpcomingRelease(release.releaseDate),
          ) &&
          !design.releases.some((release) =>
            existingBucketIds.has(release.id) || existingBucketNames.has(release.name),
          ),
        );
      if (newUpcomingDesigns.length) {
        const deliveries = await tx
          .insert(releaseAlertDeliveriesTable)
          .values(newUpcomingDesigns.flatMap((design) =>
            optedInMembers.map((member) => ({
              memberId: member.id, bucketId: design.id,
              newDesignConfirmedAt: new Date(),
              newDesignConfirmedBy: currentUserId(req)!,
              confirmedDesignReleaseIds: design.releases.map((release) => release.id),
            })),
          ))
          .onConflictDoNothing()
          .returning({ id: releaseAlertDeliveriesTable.id });
        if (deliveries.length > 0) queuedReleaseAlerts = true;
      }
    }
  });
  if (queuedReleaseAlerts) wakeReleaseAlertWorker();
  res.json(ImportCatalogResponse.parse(await catalogSummary()));
});

export default router;

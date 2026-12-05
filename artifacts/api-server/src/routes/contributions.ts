import { randomUUID } from "node:crypto";
import { Readable } from "node:stream";
import { Router, type IRouter, type Request, type Response } from "express";
import { and, count, desc, eq, gt, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import { bucketContributionsTable, bucketsTable, collectorProfilesTable, contributionUploadsTable, db } from "@workspace/db";
import {
  GetBucketContributionsParams, GetBucketContributionsResponse,
  GetMyContributionsResponse, GetContributionReviewQueueResponse,
  GetContributionPhotoParams, RequestContributionUploadBody, RequestContributionUploadResponse,
  SubmitBucketContributionBody, SubmitBucketContributionResponse,
  ReviewBucketContributionParams, ReviewBucketContributionBody, ReviewBucketContributionResponse,
} from "@workspace/api-zod";
import { currentUserId, getAdminEmail } from "../lib/collectorAccess";
import { loadCatalogDesigns } from "../lib/catalogDesignStore";
import { detectContributionPhotoType, MAX_CONTRIBUTION_PHOTO_BYTES, mayReadContributionPhoto } from "../lib/contributionPolicy";
import { ObjectStorageService } from "../lib/objectStorage";

const router: IRouter = Router();
const storage = new ObjectStorageService();

async function requireMember(req: Request, res: Response): Promise<string | null> {
  const id = currentUserId(req);
  if (!id) { res.status(401).json({ error: "Sign in to submit a contribution." }); return null; }
  const [profile] = await db.select({ id: collectorProfilesTable.id }).from(collectorProfilesTable).where(eq(collectorProfilesTable.id, id));
  if (!profile) { res.status(403).json({ error: "Complete your collector profile first." }); return null; }
  return id;
}

async function requireOwner(req: Request, res: Response): Promise<boolean> {
  if (await getAdminEmail(req)) return true;
  res.status(currentUserId(req) ? 403 : 401).json({ error: "Only the app owner can review contributions." });
  return false;
}

function publicContribution(row: typeof bucketContributionsTable.$inferSelect, canonicalDesignId: (id: string) => string) {
  return {
    id: String(row.id), bucketId: canonicalDesignId(row.bucketId), releaseId: row.bucketId,
    information: row.information,
    photoUrl: row.photoPath ? `/api/collectors/contributions/${row.id}/photo` : null,
    createdAt: row.createdAt.toISOString(),
  };
}

async function submissionRows(memberId?: string) {
  const { canonicalDesignId } = await loadCatalogDesigns();
  const rows = await db.select({
    contribution: bucketContributionsTable,
    bucketName: bucketsTable.name, destination: bucketsTable.destination, park: bucketsTable.park,
    memberName: collectorProfilesTable.name, memberEmail: collectorProfilesTable.email,
  }).from(bucketContributionsTable)
    .innerJoin(bucketsTable, eq(bucketContributionsTable.bucketId, bucketsTable.id))
    .innerJoin(collectorProfilesTable, eq(bucketContributionsTable.memberId, collectorProfilesTable.id))
    .where(memberId ? eq(bucketContributionsTable.memberId, memberId) : undefined)
    .orderBy(desc(bucketContributionsTable.createdAt));
  return rows.map(({ contribution, ...details }) => ({
    ...publicContribution(contribution, canonicalDesignId), ...details,
    status: contribution.status, reviewNote: contribution.reviewNote,
    reviewedAt: contribution.reviewedAt?.toISOString() ?? null,
  }));
}

router.get("/collectors/buckets/:id/contributions", async (req, res): Promise<void> => {
  if (!(await requireMember(req, res))) return;
  const params = GetBucketContributionsParams.safeParse(req.params);
  if (!params.success) { res.status(400).json({ error: "Invalid bucket." }); return; }
  const { canonicalDesignId, designReleaseIds } = await loadCatalogDesigns();
  const rows = await db.select().from(bucketContributionsTable).where(and(
    inArray(bucketContributionsTable.bucketId, [...designReleaseIds(params.data.id)]),
    eq(bucketContributionsTable.status, "approved"),
  )).orderBy(desc(bucketContributionsTable.createdAt));
  res.setHeader("Cache-Control", "no-store");
  res.json(GetBucketContributionsResponse.parse(rows.map((row) => publicContribution(row, canonicalDesignId))));
});

router.get("/collectors/contributions/mine", async (req, res): Promise<void> => {
  const memberId = await requireMember(req, res);
  if (!memberId) return;
  res.setHeader("Cache-Control", "private, no-store");
  res.json(GetMyContributionsResponse.parse(await submissionRows(memberId)));
});

router.get("/collectors/admin/contributions", async (req, res): Promise<void> => {
  if (!(await requireOwner(req, res))) return;
  res.setHeader("Cache-Control", "private, no-store");
  res.json(GetContributionReviewQueueResponse.parse(await submissionRows()));
});

router.post("/collectors/contribution-uploads", async (req, res): Promise<void> => {
  const memberId = await requireMember(req, res);
  if (!memberId) return;
  const body = RequestContributionUploadBody.safeParse(req.body);
  if (!body.success) { res.status(400).json({ error: "Choose a JPEG, PNG, or WebP photo no larger than 8 MB." }); return; }
  const now = Date.now();
  const dailyLimit = body.data.purpose === "listing" ? 50 : 30;
  const [recent] = await db.select({ value: count() }).from(contributionUploadsTable).where(and(
    eq(contributionUploadsTable.memberId, memberId),
    eq(contributionUploadsTable.purpose, body.data.purpose),
    gt(contributionUploadsTable.createdAt, new Date(now - 24 * 60 * 60 * 1000)),
    body.data.purpose === "listing"
      // Unused uploads expire after an hour; don't let abandoned attempts
      // consume a full-day quota. Successfully attached listing photos count.
      ? or(
        isNotNull(contributionUploadsTable.consumedAt),
        gt(contributionUploadsTable.createdAt, new Date(now - 60 * 60 * 1000)),
      )
      : undefined,
  ));
  if (recent.value >= dailyLimit) {
    const message = body.data.purpose === "listing"
      ? `Daily marketplace photo upload limit reached (${dailyLimit} photos per 24 hours). Please try again later.`
      : "Daily photo upload limit reached. Please try again tomorrow.";
    res.status(429).json({ error: message }); return;
  }
  const uploadUrl = await storage.getObjectEntityUploadURL();
  const uploadId = randomUUID();
  await db.insert(contributionUploadsTable).values({
    id: uploadId, memberId, purpose: body.data.purpose, objectPath: storage.normalizeObjectEntityPath(uploadUrl),
    contentType: body.data.contentType, size: body.data.size,
  });
  res.setHeader("Cache-Control", "private, no-store");
  res.json(RequestContributionUploadResponse.parse({ uploadId, uploadUrl }));
});

router.post("/collectors/buckets/:id/contributions", async (req, res): Promise<void> => {
  const memberId = await requireMember(req, res);
  if (!memberId) return;
  const params = GetBucketContributionsParams.safeParse(req.params);
  const body = SubmitBucketContributionBody.safeParse(req.body);
  if (!params.success || !body.success) { res.status(400).json({ error: "Check your submission and try again." }); return; }
  const information = body.data.information?.trim() ?? "";
  if (!information && !body.data.photoUploadId) { res.status(400).json({ error: "Add information or a photo before submitting." }); return; }
  const { canonicalDesignId } = await loadCatalogDesigns();
  const releaseId = ["3", "6", "10"].includes(params.data.id) ? canonicalDesignId(params.data.id) : params.data.id;
  const [bucket] = await db.select().from(bucketsTable).where(eq(bucketsTable.id, releaseId));
  if (!bucket) { res.status(404).json({ error: "Bucket release not found." }); return; }
  const [pending] = await db.select({ value: count() }).from(bucketContributionsTable).where(and(
    eq(bucketContributionsTable.memberId, memberId), eq(bucketContributionsTable.status, "pending"),
  ));
  if (pending.value >= 20) { res.status(429).json({ error: "You already have 20 submissions awaiting review." }); return; }

  let snapshotPath: string | null = null;
  let snapshotFile: Awaited<ReturnType<typeof storage.getObjectEntityFile>> | null = null;
  if (body.data.photoUploadId) {
    const [upload] = await db.select().from(contributionUploadsTable).where(and(
      eq(contributionUploadsTable.id, body.data.photoUploadId),
      eq(contributionUploadsTable.memberId, memberId),
      eq(contributionUploadsTable.purpose, "contribution"),
      isNull(contributionUploadsTable.consumedAt),
      gt(contributionUploadsTable.createdAt, new Date(Date.now() - 60 * 60 * 1000)),
    ));
    if (!upload) { res.status(400).json({ error: "Photo upload is invalid or has already been submitted. Choose the photo again." }); return; }
    try {
      const source = await storage.getObjectEntityFile(upload.objectPath);
      // Copy to an immutable private snapshot: the member's still-valid upload
      // URL must never be able to overwrite a submitted or approved photo.
      const objectId = randomUUID();
      const prefix = source.name.slice(0, source.name.lastIndexOf("uploads/"));
      snapshotFile = source.bucket.file(`${prefix}contributions/${objectId}`);
      await source.copy(snapshotFile);
      const [metadata] = await snapshotFile.getMetadata();
      const size = Number(metadata.size);
      if (!Number.isFinite(size) || size < 1 || size > MAX_CONTRIBUTION_PHOTO_BYTES || size !== upload.size || metadata.contentType !== upload.contentType) {
        throw new Error("Invalid photo metadata");
      }
      const [bytes] = await snapshotFile.download({ start: 0, end: 15 });
      if (detectContributionPhotoType(bytes) !== upload.contentType) throw new Error("Invalid image contents");
      snapshotPath = `/objects/contributions/${objectId}`;
    } catch (error) {
      if (snapshotFile) await snapshotFile.delete().catch(() => undefined);
      req.log.warn("Contribution photo upload could not be validated");
      res.status(400).json({ error: "The photo could not be validated. Finish uploading a valid JPEG, PNG, or WebP image and try again." });
      return;
    }
  }

  let savedId: number;
  try {
    savedId = await db.transaction(async (tx) => {
      if (body.data.photoUploadId) {
        const consumed = await tx.update(contributionUploadsTable).set({ consumedAt: new Date() }).where(and(
          eq(contributionUploadsTable.id, body.data.photoUploadId),
          eq(contributionUploadsTable.memberId, memberId), isNull(contributionUploadsTable.consumedAt),
        )).returning({ id: contributionUploadsTable.id });
        if (!consumed.length) throw new Error("Photo upload was already used.");
      }
      const [saved] = await tx.insert(bucketContributionsTable).values({
        memberId, bucketId: bucket.id, information, photoPath: snapshotPath, status: "pending",
      }).returning({ id: bucketContributionsTable.id });
      return saved.id;
    });
  } catch (error) {
    if (snapshotFile) await snapshotFile.delete().catch(() => undefined);
    throw error;
  }
  const saved = (await submissionRows(memberId)).find((row) => row.id === String(savedId));
  res.status(201).json(SubmitBucketContributionResponse.parse(saved));
});

router.patch("/collectors/admin/contributions/:id", async (req, res): Promise<void> => {
  if (!(await requireOwner(req, res))) return;
  const params = ReviewBucketContributionParams.safeParse(req.params);
  const body = ReviewBucketContributionBody.safeParse(req.body);
  if (!params.success || !body.success || !/^[1-9]\d*$/.test(params.data.id)) { res.status(400).json({ error: "Invalid review." }); return; }
  const updated = await db.update(bucketContributionsTable).set({
    status: body.data.decision, reviewNote: body.data.reviewNote?.trim() ?? "",
    reviewedAt: new Date(), reviewedBy: currentUserId(req),
  }).where(and(
    eq(bucketContributionsTable.id, Number(params.data.id)), eq(bucketContributionsTable.status, "pending"),
  )).returning({ id: bucketContributionsTable.id });
  if (!updated.length) { res.status(409).json({ error: "This submission was already reviewed or no longer exists. Refresh the review list." }); return; }
  res.json(ReviewBucketContributionResponse.parse({ success: true }));
});

router.get("/collectors/contributions/:id/photo", async (req, res): Promise<void> => {
  const params = GetContributionPhotoParams.safeParse(req.params);
  if (!params.success || !/^[1-9]\d*$/.test(params.data.id)) { res.status(404).json({ error: "Photo not found." }); return; }
  const [row] = await db.select().from(bucketContributionsTable).where(eq(bucketContributionsTable.id, Number(params.data.id)));
  if (!row?.photoPath) { res.status(404).json({ error: "Photo not found." }); return; }
  const viewer = currentUserId(req);
  const owner = row.status !== "approved" && viewer && viewer !== row.memberId ? !!(await getAdminEmail(req)) : false;
  if (!mayReadContributionPhoto(row.status, row.memberId, viewer, !!owner)) { res.status(404).json({ error: "Photo not found." }); return; }
  try {
    const file = await storage.getObjectEntityFile(row.photoPath);
    const response = await storage.downloadObject(file, 0);
    response.headers.forEach((value, key) => res.setHeader(key, value));
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    if (response.body) {
      const stream = Readable.fromWeb(response.body as ReadableStream<Uint8Array>);
      stream.on("error", (error) => { req.log.error({ err: error }, "Contribution photo stream failed"); res.destroy(); });
      stream.pipe(res);
    } else res.end();
  } catch (error) {
    req.log.warn("Contribution photo unavailable");
    if (!res.headersSent) res.status(404).json({ error: "Photo not found." });
  }
});

export default router;

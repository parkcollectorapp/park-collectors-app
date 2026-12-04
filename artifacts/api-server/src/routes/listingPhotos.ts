import { Router, type IRouter } from "express";
import { and, eq, sql } from "drizzle-orm";
import { collectorProfilesTable, contributionUploadsTable, db, listingsTable } from "@workspace/db";
import { currentUserId, getAdminEmail, isAdminEmail } from "../lib/collectorAccess";
import { ObjectStorageService } from "../lib/objectStorage";
import { getOrCreateListingThumbnail } from "../lib/listingPhotoVariants";

const router: IRouter = Router();
const storage = new ObjectStorageService();

router.get("/collectors/listing-photos/:id", async (req, res): Promise<void> => {
  const memberId = currentUserId(req);
  if (!memberId) { res.status(401).json({ error: "Sign in to view listing photos." }); return; }
  const [profile] = await db.select({ id: collectorProfilesTable.id, email: collectorProfilesTable.email }).from(collectorProfilesTable)
    .where(eq(collectorProfilesTable.id, memberId));
  if (!profile) { res.status(403).json({ error: "Complete your collector profile first." }); return; }
  const id = String(req.params.id);
  if (!/^[0-9a-f-]{36}$/i.test(id)) { res.status(404).end(); return; }
  const [upload] = await db.select().from(contributionUploadsTable).where(eq(contributionUploadsTable.id, id));
  if (!upload?.consumedAt || !upload.objectPath.startsWith("/objects/listing-photos/")) {
    res.status(404).end(); return;
  }
  if (upload.memberId !== memberId) {
    const owner = isAdminEmail(profile.email) && Boolean(await getAdminEmail(req));
    const [listing] = await db.select({ id: listingsTable.id }).from(listingsTable).where(and(
      eq(listingsTable.photoSource, "upload"), sql`${listingsTable.photoIds} @> ${JSON.stringify([id])}::jsonb`,
      owner ? undefined : eq(listingsTable.reviewStatus, "approved"),
    )).limit(1);
    if (!listing) { res.status(404).end(); return; }
  }
  try {
    const original = await storage.getObjectEntityFile(upload.objectPath);
    const thumbnail = req.query.variant === "thumbnail";
    const file = thumbnail ? await getOrCreateListingThumbnail(original) : original;
    res.setHeader("Cache-Control", thumbnail ? "private, max-age=3600" : "private, no-store");
    res.setHeader("Content-Type", thumbnail ? "image/webp" : upload.contentType);
    res.setHeader("X-Content-Type-Options", "nosniff");
    const stream = file.createReadStream();
    stream.on("error", () => { if (res.headersSent) res.destroy(); else res.status(404).end(); });
    stream.pipe(res);
  } catch { res.status(404).end(); }
});

export default router;

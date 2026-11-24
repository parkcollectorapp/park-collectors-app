import { randomUUID } from "node:crypto";
import { Router } from "express";
import { pool } from "@workspace/db";
import { referenceCatalogItems } from "@workspace/api-zod/reference-catalog";
import {
  GetAdminCatalogDiscoveriesResponse,
  GetReferenceCatalogAdditionsResponse,
  ReviewCatalogDiscoveryBody,
  ReviewCatalogDiscoveryParams,
  ReviewCatalogDiscoveryResponse,
  SubmitCatalogDiscoveryBody,
  SubmitCatalogDiscoveryResponse,
} from "@workspace/api-zod";
import { currentUserId, getAdminEmail } from "../lib/collectorAccess";
import { kickMemberNotifications } from "../lib/memberNotifications";

const router = Router();
const categories = new Set(["buckets", "sippers", "pins", "loungefly", "ears", "medallions"]);
const referenceCategories = new Set(["sippers", "pins", "loungefly", "ears", "medallions"]);
const staticItemNames = new Set(referenceCatalogItems.map(item => `${item.category}:${normalize(item.name)}`));

function normalize(value: string) {
  return value.trim().toLocaleLowerCase("en-US").replace(/\s+/g, " ");
}

function safeHttpsUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.href : null;
  } catch {
    return null;
  }
}

function destinationForPark(park: string) {
  const normalized = normalize(park);
  if (/(magic kingdom|epcot|animal kingdom|hollywood studios|typhoon lagoon|blizzard beach)/.test(normalized)) return "Walt Disney World";
  if (/(disneyland|california adventure)/.test(normalized)) return "Disneyland Resort";
  if (/(universal studios florida|islands of adventure|volcano bay|epic universe)/.test(normalized)) return "Universal Orlando Resort";
  if (normalized.includes("universal studios hollywood")) return "Universal Studios Hollywood";
  if (normalized.includes("dollywood")) return "Dollywood";
  if (normalized.includes("seaworld")) return "SeaWorld";
  return park.trim();
}

function serializeSubmission(row: {
  id: string; category: string; item_name: string; year: number | null; park: string;
  source_title: string; source_url: string; source_snippet: string; visual_description: string;
  status: string; review_note: string; created_at: Date; reviewed_at: Date | null; published_item_id: string | null;
}) {
  return {
    id: row.id,
    category: row.category,
    itemName: row.item_name,
    year: row.year,
    park: row.park,
    sourceTitle: row.source_title,
    sourceUrl: row.source_url,
    sourceSnippet: row.source_snippet,
    visualDescription: row.visual_description,
    status: row.status,
    reviewNote: row.review_note,
    createdAt: row.created_at.toISOString(),
    reviewedAt: row.reviewed_at?.toISOString() ?? null,
    publishedItemId: row.published_item_id,
  };
}

router.get("/collectors/reference-catalog/additions", async (_req, res): Promise<void> => {
  if (res.headersSent) return;
  const { rows } = await pool.query(`SELECT id,category,name,year,resorts,location,release_date,reported_on,
    price,notes,image_url,image_credit,source_url,source_title
    FROM reference_catalog_additions ORDER BY created_at DESC,id`);
  res.json(GetReferenceCatalogAdditionsResponse.parse(rows.map(row => ({
    id: row.id,
    category: row.category,
    name: row.name,
    year: row.year,
    resorts: row.resorts,
    location: row.location,
    releaseDate: row.release_date,
    reportedOn: row.reported_on,
    price: row.price,
    notes: row.notes,
    imageUrl: row.image_url,
    imageCredit: row.image_credit,
    sourceUrl: row.source_url,
    sourceTitle: row.source_title,
  }))));
});

router.post("/collectors/catalog-discoveries", async (req, res): Promise<void> => {
  if (res.headersSent) return;
  const memberId = currentUserId(req);
  if (!memberId) { res.status(401).json({ error: "Sign in is required." }); return; }
  const parsed = SubmitCatalogDiscoveryBody.safeParse(req.body);
  if (!parsed.success || !categories.has(parsed.data.category)) {
    res.status(400).json({ error: "Enter the item, category, park, and source details." });
    return;
  }
  const sourceUrl = safeHttpsUrl(parsed.data.sourceUrl);
  if (!sourceUrl) { res.status(400).json({ error: "Use a secure HTTPS source link." }); return; }
  if (parsed.data.category === "buckets" && !parsed.data.year) {
    res.status(400).json({ error: "Enter the bucket’s release year if you know it. The owner can correct it before approval." });
    return;
  }
  const id = randomUUID();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`catalog-discovery:${memberId}:${sourceUrl}`]);
    const { rows: [duplicate] } = await client.query(
      `SELECT id FROM catalog_item_submissions
       WHERE member_id=$1 AND source_url=$2 AND status='pending' LIMIT 1`,
      [memberId, sourceUrl],
    );
    if (duplicate) {
      await client.query("ROLLBACK");
      res.status(409).json({ error: "You already sent this source for owner review." });
      return;
    }
    const { rows: [profile] } = await client.query(
      "SELECT id FROM collector_profiles WHERE id=$1 AND group_confirmed=true",
      [memberId],
    );
    if (!profile) {
      await client.query("ROLLBACK");
      res.status(403).json({ error: "Complete your collector profile first." });
      return;
    }
    const { rows: [row] } = await client.query(
      `INSERT INTO catalog_item_submissions
        (id,member_id,category,item_name,year,park,visual_description,source_title,source_url,source_snippet)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
       RETURNING id,category,item_name,year,park,source_title,source_url,source_snippet,visual_description,
         status,review_note,created_at,reviewed_at,published_item_id`,
      [id, memberId, parsed.data.category, parsed.data.itemName.trim(), parsed.data.year ?? null,
        parsed.data.park.trim(), parsed.data.visualDescription.trim(), parsed.data.sourceTitle.trim(),
        sourceUrl, parsed.data.sourceSnippet.trim()],
    );
    await client.query("COMMIT");
    res.status(201).json(SubmitCatalogDiscoveryResponse.parse(serializeSubmission(row)));
  } catch {
    await client.query("ROLLBACK");
    res.status(503).json({ error: "The item could not be sent for review. Please try again." });
  } finally {
    client.release();
  }
});

router.get("/collectors/admin/catalog-discoveries", async (req, res): Promise<void> => {
  if (res.headersSent) return;
  if (!await getAdminEmail(req)) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." });
    return;
  }
  const { rows } = await pool.query(
    `SELECT id,category,item_name,year,park,source_title,source_url,source_snippet,visual_description,
      status,review_note,created_at,reviewed_at,published_item_id
     FROM catalog_item_submissions WHERE status='pending' ORDER BY created_at,id LIMIT 200`,
  );
  res.json(GetAdminCatalogDiscoveriesResponse.parse(rows.map(serializeSubmission)));
});

router.post("/collectors/admin/catalog-discoveries/:id/review", async (req, res): Promise<void> => {
  if (res.headersSent) return;
  const reviewerEmail = await getAdminEmail(req);
  if (!reviewerEmail) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." });
    return;
  }
  const params = ReviewCatalogDiscoveryParams.safeParse(req.params);
  const parsed = ReviewCatalogDiscoveryBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Choose a valid review decision and item details." });
    return;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [submission] } = await client.query<{
      id: string; member_id: string; category: string; item_name: string; year: number | null;
      park: string; source_title: string; source_url: string; source_snippet: string; visual_description: string;
      status: string;
    }>(`SELECT id,member_id,category,item_name,year,park,source_title,source_url,source_snippet,
        visual_description,status
      FROM catalog_item_submissions WHERE id=$1 FOR UPDATE`, [params.data.id]);
    if (!submission) {
      await client.query("ROLLBACK");
      res.status(404).json({ error: "Catalog submission not found." });
      return;
    }
    if (submission.status !== "pending") {
      await client.query("ROLLBACK");
      res.status(409).json({ error: "This submission has already been reviewed." });
      return;
    }
    let itemId: string | null = null;
    if (parsed.data.status === "approved") {
      const itemName = (parsed.data.itemName ?? submission.item_name).trim();
      const park = (parsed.data.park ?? submission.park).trim();
      const year = parsed.data.year ?? submission.year;
      if (!categories.has(submission.category) || itemName.length < 2 || park.length < 2 ||
          (submission.category === "buckets" && !year)) {
        await client.query("ROLLBACK");
        res.status(400).json({ error: "Enter a product name and named park. A bucket also needs its release year." });
        return;
      }
      const normalizedName = normalize(itemName);
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
        [`catalog-approval:${submission.category}:${normalizedName}`]);
      const duplicateStatic = referenceCategories.has(submission.category) &&
        staticItemNames.has(`${submission.category}:${normalizedName}`);
      const { rows: [duplicateDynamic] } = referenceCategories.has(submission.category)
        ? await client.query("SELECT id FROM reference_catalog_additions WHERE category=$1 AND lower(trim(name))=$2 LIMIT 1",
          [submission.category, normalizedName])
        : { rows: [] as { id: string }[] };
      const { rows: [duplicateBucket] } = submission.category === "buckets"
        ? await client.query("SELECT id FROM buckets WHERE lower(trim(name))=$1 LIMIT 1", [normalizedName])
        : { rows: [] as { id: string }[] };
      if (duplicateStatic || duplicateDynamic || duplicateBucket) {
        await client.query("ROLLBACK");
        res.status(409).json({ error: "A catalog item with this exact name already exists. Check that catalog entry before adding another." });
        return;
      }
      itemId = `photo-${randomUUID()}`;
      if (submission.category === "buckets") {
        await client.query(
          `INSERT INTO buckets(id,name,year,destination,park,notes,verification)
           VALUES($1,$2,$3,$4,$5,$6,$7)`,
          [itemId, itemName, year, destinationForPark(park), park, parsed.data.notes?.trim() ?? "", submission.source_url],
        );
        await client.query(
          `INSERT INTO bucket_states(member_id,bucket_id,owned)
           VALUES($1,$2,true) ON CONFLICT(member_id,bucket_id) DO UPDATE SET owned=true,updated_at=now()`,
          [submission.member_id, itemId],
        );
      } else {
        await client.query(
          `INSERT INTO reference_catalog_additions
            (id,category,name,year,resorts,location,reported_on,notes,image_url,image_credit,source_url,source_title)
           VALUES($1,$2,$3,$4,$5,$6,$7,$8,'','',$9,$10)`,
          [itemId, submission.category, itemName, year, [park], park, new Date().toISOString().slice(0, 10),
            parsed.data.notes?.trim() ?? "", submission.source_url, submission.source_title],
        );
        await client.query(
          `INSERT INTO reference_collections(member_id,item_id,category)
           VALUES($1,$2,$3) ON CONFLICT(member_id,item_id) DO NOTHING`,
          [submission.member_id, itemId, submission.category],
        );
      }
    }
    const { rows: [updated] } = await client.query(
      `UPDATE catalog_item_submissions SET status=$2,review_note=$3,published_item_id=$4,
        reviewed_at=now(),reviewed_by=$5 WHERE id=$1
       RETURNING id,category`,
      [submission.id, parsed.data.status, parsed.data.reviewNote?.trim() ?? "", itemId, currentUserId(req)],
    );
    await client.query(
      `INSERT INTO member_notification_events(id,member_id,kind,source_id,email_status)
       VALUES($1,$2,'catalog_submission_update',$3,'skipped') ON CONFLICT(id) DO NOTHING`,
      [`catalog-discovery:${submission.id}`, submission.member_id, `${parsed.data.status}:${submission.id}`],
    );
    await client.query("COMMIT");
    kickMemberNotifications();
    res.json(ReviewCatalogDiscoveryResponse.parse({
      submissionId: updated.id,
      status: parsed.data.status,
      category: updated.category,
      itemId,
    }));
  } catch (error) {
    await client.query("ROLLBACK");
    req.log.error({ message: error instanceof Error ? error.message : "unknown error" }, "Catalog discovery review failed");
    res.status(503).json({ error: "The review could not be saved. Please try again." });
  } finally {
    client.release();
  }
});

export default router;

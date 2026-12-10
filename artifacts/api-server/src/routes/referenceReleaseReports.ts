import { randomUUID } from "node:crypto";
import { Router } from "express";
import { pool } from "@workspace/db";
import {
  GetAdminReferenceReleaseReportsResponse,
  ReviewReferenceReleaseReportParams,
  ReviewReferenceReleaseReportBody,
  ReviewReferenceReleaseReportResponse,
  SubmitReferenceReleaseReportBody,
  SubmitReferenceReleaseReportResponse,
} from "@workspace/api-zod";
import { referenceItemById, type ReferenceCatalogItem } from "@workspace/api-zod/reference-catalog";
import type { ReferenceReleaseEvidence } from "@workspace/db/schema";
import { currentUserId, getAdminEmail } from "../lib/collectorAccess";

const router = Router();
const categories = new Set(["sippers", "pins", "loungefly", "ears", "medallions", "ice-cream-buckets"]);

function hasOnlyKeys(value: unknown, allowed: readonly string[]) {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).every(key => allowed.includes(key));
}

type DynamicReferenceRow = {
  id: string;
  category: string;
  name: string;
  year: number | null;
  resorts: string[];
  location: string;
  release_date: string | null;
  release_status: string;
  reported_on: string;
  price: string | null;
  notes: string;
  image_url: string;
  image_credit: string;
  source_url: string;
  source_title: string;
};

type ReportRow = {
  id: string;
  item_id: string;
  category: string;
  issue_type: string;
  details: string;
  status: string;
  evidence: ReferenceReleaseEvidence;
  review_note: string;
  created_at: Date;
  reviewed_at: Date | null;
};

function asReferenceItem(row: DynamicReferenceRow): ReferenceCatalogItem {
  return {
    id: row.id,
    category: row.category as ReferenceCatalogItem["category"],
    name: row.name,
    year: row.year,
    resorts: row.resorts ?? [],
    location: row.location,
    releaseDate: row.release_date,
    releaseStatus: row.release_status === "announced" ? "announced" : "available",
    reportedOn: row.reported_on,
    price: row.price,
    notes: row.notes,
    imageUrl: row.image_url,
    imageCredit: row.image_credit,
    sourceUrl: row.source_url,
    sourceTitle: row.source_title,
  };
}

function evidenceFor(item: ReferenceCatalogItem): ReferenceReleaseEvidence {
  return {
    id: item.id,
    category: item.category,
    name: item.name,
    year: item.year,
    resorts: [...item.resorts],
    location: item.location,
    releaseDate: item.releaseDate,
    releaseStatus: item.releaseStatus ?? null,
    reportedOn: item.reportedOn,
    listingEvidence: item.listingEvidence ?? false,
    price: item.price,
    notes: item.notes,
    imageUrl: item.imageUrl,
    imageCredit: item.imageCredit,
    sourceUrl: item.sourceUrl,
    sourceTitle: item.sourceTitle,
    availability: item.availability ?? null,
    additionalSources: (item.additionalSources ?? []).map(source => ({ ...source })),
    additionalImages: (item.additionalImages ?? []).map(image => ({ ...image })),
  };
}

function serializeReport(row: ReportRow) {
  return {
    id: row.id,
    itemId: row.item_id,
    category: row.category,
    itemName: row.evidence.name,
    issueType: row.issue_type,
    details: row.details,
    status: row.status,
    evidence: row.evidence,
    reviewNote: row.review_note,
    createdAt: row.created_at.toISOString(),
    reviewedAt: row.reviewed_at?.toISOString() ?? null,
  };
}

router.post("/collectors/reference-release-reports", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "private, no-store");
  if (res.headersSent) return;
  const memberId = currentUserId(req);
  if (!memberId) {
    res.status(401).json({ error: "Sign in is required." });
    return;
  }
  const parsed = SubmitReferenceReleaseReportBody.safeParse(req.body);
  if (!parsed.success || !categories.has(parsed.data.category) ||
      !hasOnlyKeys(req.body, ["category", "itemId", "issueType", "details"])) {
    res.status(400).json({ error: "Choose a release issue and provide valid report details." });
    return;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      "SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
      [`reference-release-report:${memberId}:${parsed.data.category}:${parsed.data.itemId}`],
    );
    const { rows: [profile] } = await client.query(
      "SELECT id FROM collector_profiles WHERE id=$1 AND group_confirmed=true",
      [memberId],
    );
    if (!profile) {
      await client.query("ROLLBACK");
      res.status(403).json({ error: "Complete your collector profile first." });
      return;
    }

    const { rows: [dynamicItem] } = await client.query<DynamicReferenceRow>(
      `SELECT id,category,name,year,resorts,location,release_date,release_status,reported_on,price,notes,image_url,image_credit,source_url,source_title
       FROM reference_catalog_additions WHERE id=$1 AND category=$2`,
      [parsed.data.itemId, parsed.data.category],
    );
    const item = dynamicItem ? asReferenceItem(dynamicItem) : referenceItemById.get(parsed.data.itemId);
    if (!item || item.category !== parsed.data.category) {
      await client.query("ROLLBACK");
      res.status(404).json({ error: "This release is not in that reference catalog." });
      return;
    }

    const { rows: [duplicate] } = await client.query(
      "SELECT id FROM reference_release_reports WHERE reporter_id=$1 AND category=$2 AND item_id=$3 AND status='pending' LIMIT 1",
      [memberId, parsed.data.category, parsed.data.itemId],
    );
    if (duplicate) {
      await client.query("ROLLBACK");
      res.status(409).json({ error: "You already have an open report for this release." });
      return;
    }
    const { rows: [count] } = await client.query<{ count: string }>(
      "SELECT count(*)::text AS count FROM reference_release_reports WHERE reporter_id=$1 AND status='pending'",
      [memberId],
    );
    if (Number(count?.count ?? 0) >= 20) {
      await client.query("ROLLBACK");
      res.status(429).json({ error: "Please wait for some of your open reports to be reviewed." });
      return;
    }

    const id = randomUUID();
    const { rows: [row] } = await client.query<ReportRow>(
      `INSERT INTO reference_release_reports
        (id,reporter_id,item_id,category,issue_type,details,evidence)
       VALUES($1,$2,$3,$4,$5,$6,$7::jsonb)
       RETURNING id,item_id,category,issue_type,details,status,evidence,review_note,created_at,reviewed_at`,
      [id, memberId, item.id, item.category, parsed.data.issueType, parsed.data.details?.trim() ?? "", JSON.stringify(evidenceFor(item))],
    );
    await client.query("COMMIT");
    res.status(201).json(SubmitReferenceReleaseReportResponse.parse(serializeReport(row)));
  } catch (err) {
    await client.query("ROLLBACK");
    req.log.error({ err }, "Could not save reference release report");
    res.status(503).json({ error: "The report could not be saved. Please try again." });
  } finally {
    client.release();
  }
});

router.get("/collectors/admin/reference-release-reports", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "private, no-store");
  if (res.headersSent) return;
  if (!await getAdminEmail(req)) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." });
    return;
  }
  const { rows } = await pool.query<ReportRow>(
    `SELECT id,item_id,category,issue_type,details,status,evidence,review_note,created_at,reviewed_at
     FROM reference_release_reports
     ORDER BY CASE WHEN status='pending' THEN 0 ELSE 1 END, created_at DESC
     LIMIT 200`,
  );
  res.json(GetAdminReferenceReleaseReportsResponse.parse(rows.map(serializeReport)));
});

router.post("/collectors/admin/reference-release-reports/:id/review", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "private, no-store");
  if (res.headersSent) return;
  const reviewerEmail = await getAdminEmail(req);
  if (!reviewerEmail) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." });
    return;
  }
  const params = ReviewReferenceReleaseReportParams.safeParse(req.params);
  const parsed = ReviewReferenceReleaseReportBody.safeParse(req.body);
  if (!params.success || !parsed.success ||
      !hasOnlyKeys(req.body, ["status", "reviewNote"])) {
    res.status(400).json({ error: "Choose a valid review decision and note." });
    return;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [report] } = await client.query<{ id: string; status: string }>(
      "SELECT id,status FROM reference_release_reports WHERE id=$1 FOR UPDATE",
      [params.data.id],
    );
    if (!report) {
      await client.query("ROLLBACK");
      res.status(404).json({ error: "Release report not found." });
      return;
    }
    if (report.status !== "pending") {
      await client.query("ROLLBACK");
      res.status(409).json({ error: "This release report has already been reviewed." });
      return;
    }
    const reviewedAt = new Date();
    await client.query(
      `UPDATE reference_release_reports
       SET status=$2,review_note=$3,reviewed_at=$4,reviewed_by=$5
       WHERE id=$1`,
      [report.id, parsed.data.status, parsed.data.reviewNote?.trim() ?? "", reviewedAt, reviewerEmail],
    );
    await client.query("COMMIT");
    res.json(ReviewReferenceReleaseReportResponse.parse({
      reportId: report.id,
      status: parsed.data.status,
      reviewedAt: reviewedAt.toISOString(),
    }));
  } catch (err) {
    await client.query("ROLLBACK");
    req.log.error({ err }, "Could not review reference release report");
    res.status(503).json({ error: "The report could not be updated. Please try again." });
  } finally {
    client.release();
  }
});

export default router;

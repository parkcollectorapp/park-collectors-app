import { createHash } from "node:crypto";
import { pool, type PoolClient } from "@workspace/db";
import { referenceCatalogItems } from "@workspace/api-zod/reference-catalog";
import { extractVerifiedReleaseCandidate } from "./releaseResearchCandidate";
import { easternDay, type ResearchCategory } from "./releaseResearchCategories";

type Finding = {
  id: string;
  url: string;
  title: string;
  summary: string;
  sourceImageUrl: string | null;
};

const referenceCategories = new Set<ResearchCategory>([
  "sippers", "pins", "loungefly", "ears", "medallions", "ice-cream-buckets",
]);

function normalized(value: string) {
  return value.trim().toLocaleLowerCase("en-US").replace(/\s+/g, " ");
}

function productId(category: ResearchCategory, name: string, year: number, resort: string) {
  const identity = `${category}:${normalized(name)}:${year}:${normalized(resort)}`;
  return `auto-${category}-${createHash("sha256").update(identity).digest("hex").slice(0, 24)}`;
}

export async function alreadyCataloged(sql: Pick<PoolClient, "query">, category: ResearchCategory, name: string) {
  const needle = normalized(name);
  if (referenceCategories.has(category)) {
    if (referenceCatalogItems.some(item => item.category === category && normalized(item.name) === needle)) return true;
    const { rows } = await sql.query(
      "SELECT 1 FROM reference_catalog_additions WHERE category=$1 AND lower(trim(name))=$2 LIMIT 1",
      [category, needle],
    );
    return rows.length > 0;
  }
  const { rows } = await sql.query(
    "SELECT 1 FROM buckets WHERE lower(trim(name))=$1 LIMIT 1",
    [needle],
  );
  return rows.length > 0;
}

async function createCatalogRecord(
  sql: Pick<PoolClient, "query">,
  finding: Finding,
  category: ResearchCategory,
  itemId: string,
  candidate: NonNullable<ReturnType<typeof extractVerifiedReleaseCandidate>>,
  now: Date,
) {
  const notes = finding.summary.trim().slice(0, 4000);
  if (category === "buckets") {
    const { rowCount } = await sql.query(
      `INSERT INTO buckets(id,name,year,release_date,date_precision,destination,park,notes,verification,image_url)
       VALUES($1,$2,$3,$4,'day',$5,$6,$7,$8,$9) ON CONFLICT(id) DO NOTHING`,
      [itemId, candidate.name, candidate.year, candidate.releaseDate, candidate.resort,
        candidate.location, notes, finding.url, candidate.imageUrl],
    );
    return (rowCount ?? 0) > 0;
  }

  const status = candidate.releaseDate > easternDay(now) ? "announced" : "available";
  const { rowCount } = await sql.query(
    `INSERT INTO reference_catalog_additions
      (id,category,name,year,resorts,location,release_date,release_status,reported_on,price,notes,
       image_url,image_credit,source_url,source_title)
     VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
     ON CONFLICT(id) DO NOTHING`,
    [itemId, category, candidate.name, candidate.year, [candidate.resort], candidate.location,
      candidate.releaseDate, status, easternDay(now), candidate.price, notes, candidate.imageUrl ?? "",
      new URL(finding.url).hostname, finding.url, finding.title],
  );
  return (rowCount ?? 0) > 0;
}

async function enqueueMemberAlerts(
  sql: Pick<PoolClient, "query">,
  itemId: string,
  category: ResearchCategory,
) {
  const itemUrl = category === "buckets"
    ? `/bucket/${encodeURIComponent(itemId)}`
    : `/catalog/${category}/${encodeURIComponent(itemId)}`;
  const result = await sql.query<{ email_status: string }>(
    `INSERT INTO member_notification_events(id,member_id,kind,source_id,thread_id,email_status,push_queued)
     SELECT 'catalog-release:'||$1||':'||id,id,'release_announcement',$1,$2,
       CASE WHEN release_emails THEN 'pending' ELSE 'skipped' END,true
     FROM collector_profiles WHERE group_confirmed=true
      ON CONFLICT(id) DO NOTHING
      RETURNING email_status`,
    [itemId, itemUrl],
  );
  return result.rows.filter(row => row.email_status === "pending").length;
}

/**
 * Publish a monitor-approved bucket inside the caller's transaction. It shares
 * the catalog insert and member notification queue with daily research while
 * leaving release_research_findings and its official-domain policy untouched.
 */
export async function publishBucketAnnouncementInTransaction(
  sql: Pick<PoolClient, "query">,
  finding: Finding,
  candidate: NonNullable<ReturnType<typeof extractVerifiedReleaseCandidate>>,
  now = new Date(),
) {
  if (candidate.category !== "buckets") throw new Error("Bucket announcements can only publish popcorn buckets.");
  if (await alreadyCataloged(sql, "buckets", candidate.name)) {
    return { published: false, itemId: null, emailedMembersQueued: 0 };
  }
  const itemId = productId(candidate.category, candidate.name, candidate.year, candidate.resort);
  const inserted = await createCatalogRecord(sql, finding, candidate.category, itemId, candidate, now);
  if (!inserted) return { published: false, itemId: null, emailedMembersQueued: 0 };
  const emailedMembersQueued = await enqueueMemberAlerts(sql, itemId, candidate.category);
  return { published: true, itemId, emailedMembersQueued };
}

export async function publishVerifiedFinding(
  finding: Finding,
  options: { now?: Date } = {},
) {
  const now = options.now ?? new Date();
  const candidate = extractVerifiedReleaseCandidate(finding, now);
  if (!candidate) return { published: false, itemId: null };

  const itemId = productId(candidate.category, candidate.name, candidate.year, candidate.resort);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))",
      [`release-publication:${candidate.category}:${normalized(candidate.name)}`]);
    const { rows: [source] } = await client.query(
      "SELECT status FROM release_research_findings WHERE id=$1 FOR UPDATE",
      [finding.id],
    );
    if (source?.status !== "pending") {
      await client.query("ROLLBACK");
      return { published: false, itemId: null };
    }
    if (await alreadyCataloged(client, candidate.category, candidate.name)) {
      await client.query("ROLLBACK");
      return { published: false, itemId: null };
    }
    const inserted = await createCatalogRecord(client, finding, candidate.category, itemId, candidate, now);
    if (!inserted) {
      await client.query("ROLLBACK");
      return { published: false, itemId: null };
    }
    await enqueueMemberAlerts(client, itemId, candidate.category);
    const { rowCount: updated } = await client.query(
      `UPDATE release_research_findings SET status='published',reviewed_at=now(),
       reviewed_by='automatic-verified-source',published_item_id=$2,published_category=$3
       WHERE id=$1 AND status='pending'`,
      [finding.id, itemId, candidate.category],
    );
    if (!updated) throw new Error("The research finding changed before publication completed.");
    await client.query("COMMIT");
    return { published: true, itemId };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

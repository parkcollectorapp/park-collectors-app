import { randomUUID } from "node:crypto";
import { pool, type PoolClient } from "@workspace/db";
import {
  extractVerifiedReleaseCandidate,
  hasNewDesignEvidence,
  isReReleaseEvidence,
  nameFromTitle,
} from "./releaseResearchCandidate";
import { alreadyCataloged, publishBucketAnnouncementInTransaction } from "./releaseResearchPublisher";
import { sendCatalogReleaseEmail } from "./memberNotificationTransport";
import {
  BUCKET_ANNOUNCEMENT_SOURCES,
  extractRetailPriceCents,
  fetchBucketAnnouncementArticle,
  pollBucketAnnouncementSource,
  type BucketAnnouncementArticle,
  type BucketAnnouncementSource,
} from "./bucketAnnouncementSources";
import { usZip } from "./marketplaceShipping";
import { canonicalSource } from "./releaseResearch";

const ALLOWED_DOMAINS = BUCKET_ANNOUNCEMENT_SOURCES.map(source => source.domain);
const RELEASE_CATEGORIES = ["buckets"] as const;

export type BucketAnnouncementStatus =
  | "seen"
  | "published"
  | "skipped_not_new"
  | "skipped_rerelease"
  | "skipped_duplicate"
  | "price_pending"
  | "error";

export interface BucketAnnouncementEvaluation {
  article: BucketAnnouncementArticle;
  bucketName: string | null;
  normalizedName: string | null;
  candidate: NonNullable<ReturnType<typeof extractVerifiedReleaseCandidate>> | null;
  status: "skipped_not_new" | "skipped_rerelease" | "candidate";
  retailPriceCents: number | null;
  listingPriceCents: number | null;
}

export interface BucketAnnouncementRunResult {
  status: "completed" | "disabled" | "running";
  checked: Record<string, number>;
  newAnnouncements: Array<{
    bucketName: string;
    source: string;
    articleUrl: string;
    retailPriceCents: number | null;
    listingPriceCents: number | null;
    listingId: number | null;
    emailedMembersQueued: number;
    detail?: string;
  }>;
  skipped: Record<string, number>;
  errors: string[];
}

export interface BucketAnnouncementMonitorDependencies {
  pollSource(source: BucketAnnouncementSource): Promise<BucketAnnouncementArticle[]>;
  fetchArticle(article: BucketAnnouncementArticle): Promise<BucketAnnouncementArticle>;
  hasArticleUrl(url: string): Promise<boolean>;
  hasLoggedName(name: string): Promise<boolean>;
  isCataloged(name: string): Promise<boolean>;
  queuedEmailRecipientCount(): Promise<number>;
  persist(evaluation: BucketAnnouncementEvaluation): Promise<{
    status: BucketAnnouncementStatus;
    bucketId: string | null;
    listingId: number | null;
    emailedMembersQueued: number;
    detail: string;
  }>;
  persistError(article: BucketAnnouncementArticle, detail: string): Promise<void>;
  sendEmail(email: string, release: Parameters<typeof sendCatalogReleaseEmail>[1], key: string): Promise<unknown>;
}

export function bucketAnnouncementMonitorEnabled(value = process.env.BUCKET_ANNOUNCE_ENABLED): boolean {
  const normalized = value?.trim().toLowerCase();
  return normalized !== "false" && normalized !== "0";
}

export function bucketAnnouncementSellerEmail(): string {
  return process.env.BUCKET_ANNOUNCE_SELLER_EMAIL?.trim().toLowerCase() || "sammywhite83@gmail.com";
}

export function evaluateBucketAnnouncement(
  article: BucketAnnouncementArticle,
  now = new Date(),
): BucketAnnouncementEvaluation {
  const body = `${article.title}. ${article.summary}`;
  const possibleName = nameFromTitle(article.title, "buckets");
  if (isReReleaseEvidence(body)) {
    const name = possibleName;
    return {
      article, bucketName: name, normalizedName: name ? normalizeBucketName(name) : null,
      candidate: null, status: "skipped_rerelease", retailPriceCents: null, listingPriceCents: null,
    };
  }
  if (!hasNewDesignEvidence(body)) {
    const name = possibleName;
    return {
      article, bucketName: name, normalizedName: name ? normalizeBucketName(name) : null,
      candidate: null, status: "skipped_not_new", retailPriceCents: null, listingPriceCents: null,
    };
  }
  const candidate = extractVerifiedReleaseCandidate(
    { title: article.title, summary: article.summary, url: article.url, sourceImageUrl: article.sourceImageUrl },
    now,
    { trustedDomains: ALLOWED_DOMAINS, categories: RELEASE_CATEGORIES },
  );
  if (!candidate || candidate.category !== "buckets") {
    const name = possibleName;
    return {
      article, bucketName: name, normalizedName: name ? normalizeBucketName(name) : null,
      candidate: null, status: "skipped_not_new", retailPriceCents: null, listingPriceCents: null,
    };
  }
  const productName = candidate.name.replace(/\bpopcorn\s+bucket\b/i, "").replace(/\b20\d{2}\b/g, "").trim();
  if (!/[a-z]{3}/i.test(productName)) {
    return {
      article, bucketName: candidate.name, normalizedName: normalizeBucketName(candidate.name),
      candidate: null, status: "skipped_not_new", retailPriceCents: null, listingPriceCents: null,
    };
  }
  const retailPriceCents = extractRetailPriceCents(article.summary);
  return {
    article,
    bucketName: candidate.name,
    normalizedName: normalizeBucketName(candidate.name),
    candidate,
    status: "candidate",
    retailPriceCents,
    listingPriceCents: retailPriceCents === null ? null : retailPriceCents + 2_000,
  };
}

export function normalizeBucketName(value: string): string {
  return value.normalize("NFKC").trim().toLocaleLowerCase("en-US").replace(/\s+/g, " ");
}

export async function initializeBucketAnnouncements(sql: Pick<PoolClient, "query"> = pool) {
  await sql.query(`CREATE TABLE IF NOT EXISTS bucket_announcement_log (
    id serial PRIMARY KEY,
    source text NOT NULL,
    article_url text NOT NULL,
    article_title text NOT NULL,
    bucket_name text,
    normalized_name text,
    retail_price_cents integer,
    listing_price_cents integer,
    bucket_id text REFERENCES buckets(id) ON DELETE SET NULL,
    listing_id integer REFERENCES listings(id) ON DELETE SET NULL,
    status text NOT NULL CHECK (status IN (
      'seen', 'published', 'skipped_not_new', 'skipped_rerelease',
      'skipped_duplicate', 'price_pending', 'error'
    )),
    detail text NOT NULL DEFAULT '',
    detected_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await sql.query(`CREATE UNIQUE INDEX IF NOT EXISTS bucket_announcement_log_article_url_uq
    ON bucket_announcement_log(article_url)`);
  await sql.query(`CREATE INDEX IF NOT EXISTS bucket_announcement_log_name_idx
    ON bucket_announcement_log(normalized_name)`);
  await sql.query(`CREATE INDEX IF NOT EXISTS bucket_announcement_log_detected_idx
    ON bucket_announcement_log(detected_at)`);
  await sql.query(`CREATE TABLE IF NOT EXISTS bucket_announcement_runs (
    id text PRIMARY KEY,
    started_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz,
    summary jsonb
  )`);
  await sql.query(`CREATE INDEX IF NOT EXISTS bucket_announcement_runs_started_idx
    ON bucket_announcement_runs(started_at)`);
}

function createProductionDependencies(): BucketAnnouncementMonitorDependencies {
  return {
    pollSource: source => pollBucketAnnouncementSource(source),
    fetchArticle: article => fetchBucketAnnouncementArticle(article),
    async hasArticleUrl(url) {
      const { rows } = await pool.query("SELECT 1 FROM bucket_announcement_log WHERE article_url=$1 LIMIT 1", [url]);
      return rows.length > 0;
    },
    async hasLoggedName(name) {
      const { rows } = await pool.query("SELECT 1 FROM bucket_announcement_log WHERE normalized_name=$1 LIMIT 1", [normalizeBucketName(name)]);
      return rows.length > 0;
    },
    async isCataloged(name) {
      return alreadyCataloged(pool, "buckets", name);
    },
    async queuedEmailRecipientCount() {
      const { rows: [row] } = await pool.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM collector_profiles WHERE group_confirmed=true AND release_emails=true AND email IS NOT NULL AND btrim(email)<>''",
      );
      return Number(row?.count ?? 0);
    },
    persist: persistEvaluation,
    persistError: persistArticleError,
    sendEmail: sendCatalogReleaseEmail,
  };
}

function insertLog(
  sql: Pick<PoolClient, "query">,
  evaluation: BucketAnnouncementEvaluation,
  status: BucketAnnouncementStatus,
  detail = "",
) {
  return sql.query<{ id: number }>(`INSERT INTO bucket_announcement_log
    (source,article_url,article_title,bucket_name,normalized_name,retail_price_cents,listing_price_cents,status,detail)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT(article_url) DO NOTHING RETURNING id`,
  [
    evaluation.article.source.domain,
    evaluation.article.url,
    evaluation.article.title,
    evaluation.bucketName,
    evaluation.normalizedName,
    evaluation.retailPriceCents,
    evaluation.listingPriceCents,
    status,
    detail,
  ]);
}

async function persistEvaluation(evaluation: BucketAnnouncementEvaluation) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`bucket-announcement-url:${evaluation.article.url}`]);
    const { rows: [knownUrl] } = await client.query("SELECT id FROM bucket_announcement_log WHERE article_url=$1", [evaluation.article.url]);
    if (knownUrl) {
      await client.query("ROLLBACK");
      return { status: "skipped_duplicate" as const, bucketId: null, listingId: null, emailedMembersQueued: 0, detail: "article_already_logged" };
    }
    if (evaluation.normalizedName) {
      await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`bucket-announcement-name:${evaluation.normalizedName}`]);
      const { rows: [knownName] } = await client.query(
        "SELECT id FROM bucket_announcement_log WHERE normalized_name=$1 LIMIT 1",
        [evaluation.normalizedName],
      );
      if (knownName) {
        const logged = await insertLog(client, evaluation, "skipped_duplicate", "normalized_name_already_logged");
        if (!logged.rows[0]) {
          await client.query("ROLLBACK");
          return { status: "skipped_duplicate" as const, bucketId: null, listingId: null, emailedMembersQueued: 0, detail: "article_already_logged" };
        }
        await client.query("COMMIT");
        return { status: "skipped_duplicate" as const, bucketId: null, listingId: null, emailedMembersQueued: 0, detail: "normalized_name_already_logged" };
      }
    }
    if (evaluation.status !== "candidate") {
      const status = evaluation.status;
      const logged = await insertLog(client, evaluation, status);
      if (!logged.rows[0]) {
        await client.query("ROLLBACK");
        return { status: "skipped_duplicate" as const, bucketId: null, listingId: null, emailedMembersQueued: 0, detail: "article_already_logged" };
      }
      await client.query("COMMIT");
      return { status, bucketId: null, listingId: null, emailedMembersQueued: 0, detail: "" };
    }
    if (!evaluation.candidate) throw new Error("Candidate evaluation is incomplete.");
    if (await alreadyCataloged(client, "buckets", evaluation.candidate.name)) {
      const logged = await insertLog(client, evaluation, "skipped_duplicate", "bucket_name_already_cataloged");
      if (!logged.rows[0]) {
        await client.query("ROLLBACK");
        return { status: "skipped_duplicate" as const, bucketId: null, listingId: null, emailedMembersQueued: 0, detail: "article_already_logged" };
      }
      await client.query("COMMIT");
      return { status: "skipped_duplicate" as const, bucketId: null, listingId: null, emailedMembersQueued: 0, detail: "bucket_name_already_cataloged" };
    }
    const logged = await insertLog(client, evaluation, "seen");
    const logId = logged.rows[0]?.id;
    if (!logId) {
      await client.query("ROLLBACK");
      return { status: "skipped_duplicate" as const, bucketId: null, listingId: null, emailedMembersQueued: 0, detail: "article_already_logged" };
    }
    const published = await publishBucketAnnouncementInTransaction(
      client,
      {
        id: `bucket-announcement:${logId}`,
        url: evaluation.article.url,
        title: evaluation.article.title,
        summary: evaluation.article.summary,
        sourceImageUrl: evaluation.article.sourceImageUrl,
      },
      evaluation.candidate,
    );
    if (!published.published || !published.itemId) {
      await client.query(`UPDATE bucket_announcement_log SET status='skipped_duplicate',
        detail='bucket_name_already_cataloged' WHERE id=$1`, [logId]);
      await client.query("COMMIT");
      return { status: "skipped_duplicate" as const, bucketId: null, listingId: null, emailedMembersQueued: 0, detail: "bucket_name_already_cataloged" };
    }

    let listingId: number | null = null;
    let status: BucketAnnouncementStatus = evaluation.retailPriceCents === null ? "price_pending" : "published";
    let detail = "";
    if (evaluation.retailPriceCents !== null && evaluation.listingPriceCents !== null) {
      const configuredOwner = bucketAnnouncementSellerEmail();
      const { rows: [owner] } = configuredOwner
        ? await client.query<{ id: string }>("SELECT id FROM collector_profiles WHERE lower(trim(email))=$1 LIMIT 1", [configuredOwner])
        : { rows: [] as { id: string }[] };
      if (!owner) {
        status = "error";
        detail = "seller_profile_missing";
      } else {
        const { rows: [shipping] } = await client.query<{
          return_address: Record<string, string> | null;
          parcel: { weightOz?: number } | null;
        }>("SELECT return_address,parcel FROM seller_shipping_profiles WHERE member_id=$1", [owner.id]);
        let sellerZip: string | null = null;
        let packageWeightOz: string | null = null;
        if (shipping?.return_address) {
          const rawZip = shipping.return_address.postalCode ?? shipping.return_address.postal_code ?? "";
          try { sellerZip = usZip(rawZip); }
          catch { detail = "seller_shipping_profile_invalid"; }
          if (shipping.parcel?.weightOz && Number.isFinite(Number(shipping.parcel.weightOz))) {
            packageWeightOz = String(shipping.parcel.weightOz);
          }
        } else {
          detail = "seller_shipping_profile_missing";
        }
        const { rows: [listing] } = await client.query<{ id: number }>(`INSERT INTO listings
          (product_category,sale_unit,item_count,item_title,listing_title,park,reference_item_id,
           photo_source,photo_ids,bucket_id,member_id,type,price,shipping_price,seller_zip,
           package_weight_oz,status,review_status,condition,notes,quantity_available,bundle_eligible)
          VALUES('bucket','single',1,NULL,$1,$2,NULL,'catalog','[]'::jsonb,$3,$4,'sale',$5,0,$6,$7,
           'listed','approved','New',$8,1,false)
          RETURNING id`, [
          evaluation.candidate.name,
          evaluation.candidate.location,
          published.itemId,
          owner.id,
          (evaluation.listingPriceCents / 100).toFixed(2),
          sellerZip,
          packageWeightOz,
          `New-release announcement from ${evaluation.article.source.name}: ${evaluation.article.url}`,
        ]);
        listingId = listing?.id ?? null;
        if (!listingId) throw new Error("Announcement marketplace listing could not be created.");
      }
    }
    await client.query(`UPDATE bucket_announcement_log SET status=$2,detail=$3,bucket_id=$4,
      listing_id=$5 WHERE id=$1`,
    [logId, status, detail, published.itemId, listingId]);
    await client.query("COMMIT");
    return {
      status,
      bucketId: published.itemId,
      listingId,
      emailedMembersQueued: published.emailedMembersQueued,
      detail,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function persistArticleError(article: BucketAnnouncementArticle, detail: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`bucket-announcement-url:${article.url}`]);
    await client.query(`INSERT INTO bucket_announcement_log
      (source,article_url,article_title,status,detail)
      VALUES($1,$2,$3,'error',$4) ON CONFLICT(article_url) DO NOTHING`,
    [article.source.domain, article.url, article.title, detail.slice(0, 500)]);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

function createEmptyResult(status: BucketAnnouncementRunResult["status"]): BucketAnnouncementRunResult {
  return {
    status,
    checked: Object.fromEntries(BUCKET_ANNOUNCEMENT_SOURCES.map(source => [source.domain, 0])),
    newAnnouncements: [],
    skipped: { skipped_not_new: 0, skipped_rerelease: 0, skipped_duplicate: 0 },
    errors: [],
  };
}

export async function runBucketAnnouncementMonitor(
  options: { dryRun?: boolean; testEmail?: string; now?: Date } = {},
  injected?: BucketAnnouncementMonitorDependencies,
): Promise<BucketAnnouncementRunResult> {
  if (!bucketAnnouncementMonitorEnabled()) return createEmptyResult("disabled");
  const dryRun = options.dryRun === true;
  const deps = injected ?? createProductionDependencies();
  let lockClient: PoolClient | null = null;
  let runId: string | null = null;
  if (!dryRun && !injected) {
    lockClient = await pool.connect();
    try {
      const { rows: [lock] } = await lockClient.query<{ locked: boolean }>(
        "SELECT pg_try_advisory_lock(hashtextextended('bucket-announcement-monitor',0)) AS locked",
      );
      if (!lock?.locked) {
        lockClient.release();
        return { ...createEmptyResult("running"), errors: ["A bucket announcement run is already active."] };
      }
      runId = randomUUID();
      await lockClient.query("INSERT INTO bucket_announcement_runs(id) VALUES($1)", [runId]);
    } catch (error) {
      try { await lockClient.query("SELECT pg_advisory_unlock(hashtextextended('bucket-announcement-monitor',0))"); }
      finally { lockClient.release(); }
      throw error;
    }
    if (!runId) {
      lockClient.release();
      return { ...createEmptyResult("running"), errors: ["A bucket announcement run is already active."] };
    }
  }
  const result = createEmptyResult("completed");
  const dryRunCandidates: BucketAnnouncementEvaluation[] = [];
  try {
    const listings = await Promise.all(BUCKET_ANNOUNCEMENT_SOURCES.map(async source => {
      try {
        const articles = await deps.pollSource(source);
        result.checked[source.domain] = articles.length;
        return articles;
      } catch (error) {
        result.errors.push(`${source.domain}: ${safeError(error)}`);
        return [];
      }
    }));
    await mapConcurrent(listings.flat(), 4, async article => {
      const canonicalUrl = canonicalSource(article.url);
      if (!canonicalUrl) {
        result.errors.push(`${article.source.domain}: invalid article URL skipped`);
        return;
      }
      article.url = canonicalUrl;
      try {
        if (await deps.hasArticleUrl(canonicalUrl)) {
          result.skipped.skipped_duplicate!++;
          return;
        }
        const fullArticle = await deps.fetchArticle(article);
        const evaluation = evaluateBucketAnnouncement(fullArticle, options.now);
        if (evaluation.status !== "candidate" || !evaluation.candidate) {
          if (!dryRun) {
            const stored = await deps.persist(evaluation);
            result.skipped[stored.status] = (result.skipped[stored.status] ?? 0) + 1;
          } else {
            result.skipped[evaluation.status] = (result.skipped[evaluation.status] ?? 0) + 1;
          }
          return;
        }
        if (evaluation.normalizedName && await deps.hasLoggedName(evaluation.normalizedName)) {
          result.skipped.skipped_duplicate!++;
          if (!dryRun) {
            const stored = await deps.persist({ ...evaluation, status: "candidate" });
            if (stored.status !== "skipped_duplicate") result.errors.push(`${canonicalUrl}: duplicate name log could not be confirmed`);
          }
          return;
        }
        if (await deps.isCataloged(evaluation.candidate.name)) {
          result.skipped.skipped_duplicate!++;
          if (!dryRun) {
            const stored = await deps.persist({ ...evaluation, status: "candidate" });
            if (stored.status !== "skipped_duplicate") result.errors.push(`${canonicalUrl}: catalog duplicate could not be recorded`);
          }
          return;
        }
        if (dryRun) {
          dryRunCandidates.push(evaluation);
          const emailedMembersQueued = await deps.queuedEmailRecipientCount();
          result.newAnnouncements.push({
            bucketName: evaluation.candidate.name,
            source: article.source.domain,
            articleUrl: canonicalUrl,
            retailPriceCents: evaluation.retailPriceCents,
            listingPriceCents: evaluation.listingPriceCents,
            listingId: null,
            emailedMembersQueued,
          });
          return;
        }
        const stored = await deps.persist(evaluation);
        if (stored.status === "published" || stored.status === "price_pending" ||
            (stored.status === "error" && stored.bucketId)) {
          result.newAnnouncements.push({
            bucketName: evaluation.candidate.name,
            source: article.source.domain,
            articleUrl: canonicalUrl,
            retailPriceCents: evaluation.retailPriceCents,
            listingPriceCents: evaluation.listingPriceCents,
            listingId: stored.listingId,
            emailedMembersQueued: stored.emailedMembersQueued,
            ...(stored.detail ? { detail: stored.detail } : {}),
          });
          if (stored.status === "error") result.errors.push(`${canonicalUrl}: ${stored.detail || "announcement listing could not be completed"}`);
        } else if (stored.status === "skipped_duplicate") {
          result.skipped.skipped_duplicate!++;
        } else if (stored.status === "error") {
          result.errors.push(`${canonicalUrl}: ${stored.detail || "announcement publication failed"}`);
        }
      } catch (error) {
        result.errors.push(`${canonicalUrl}: ${safeError(error)}`);
        if (!dryRun) {
          try { await deps.persistError(article, safeError(error)); }
          catch { /* Keep the original error; a failed database is already reported. */ }
        }
      }
    });
    if (dryRun && options.testEmail) {
      const sample = [...dryRunCandidates].sort((a, b) =>
        Number(b.retailPriceCents !== null) - Number(a.retailPriceCents !== null),
      )[0];
      const sampleCandidate = sample?.candidate;
      const release = sampleCandidate ? {
        name: sampleCandidate.name,
        category: "buckets",
        location: sampleCandidate.location,
        releaseDate: sampleCandidate.releaseDate,
        path: `/bucket/${encodeURIComponent(`preview-${normalizeBucketName(sampleCandidate.name).replace(/[^a-z0-9]+/g, "-")}`)}`,
        announcement: {
          sourceName: sample!.article.source.name,
          articleUrl: sample!.article.url,
          retailPriceCents: sample!.retailPriceCents,
          listingPriceCents: sample!.listingPriceCents,
          listingId: null,
        },
        sample: true,
      } : {
        name: "Sample Popcorn Bucket",
        category: "buckets",
        location: "Sample location",
        releaseDate: null,
        path: "/releases",
        announcement: { sourceName: "Sample source", articleUrl: null, retailPriceCents: null, listingPriceCents: null, listingId: null },
        sample: true,
      };
      try {
        await deps.sendEmail(options.testEmail, release, `bucket-announcement-sample:${randomUUID()}`);
      } catch (error) {
        result.errors.push(`Test email: ${safeError(error)}`);
      }
    }
    if (runId && lockClient) {
      await lockClient.query("UPDATE bucket_announcement_runs SET finished_at=now(),summary=$2::jsonb WHERE id=$1", [runId, JSON.stringify(result)]);
    }
    return result;
  } finally {
    if (lockClient) {
      try { await lockClient.query("SELECT pg_advisory_unlock(hashtextextended('bucket-announcement-monitor',0))"); }
      finally { lockClient.release(); }
    }
  }
}

export async function getBucketAnnouncementStatus() {
  const { rows: [run] } = await pool.query<{ summary: BucketAnnouncementRunResult | null }>(
    "SELECT summary FROM bucket_announcement_runs ORDER BY started_at DESC LIMIT 1",
  );
  const configuredOwner = process.env.POPCORN_ADMIN_EMAIL?.trim();
  const { rows: [shipping] } = configuredOwner
    ? await pool.query<{ present: boolean }>(`SELECT EXISTS(
        SELECT 1 FROM seller_shipping_profiles s JOIN collector_profiles p ON p.id=s.member_id
        WHERE lower(trim(p.email))=lower(trim($1)) AND s.return_address IS NOT NULL AND s.parcel IS NOT NULL
      ) AS present`, [configuredOwner])
    : { rows: [] as { present: boolean }[] };
  const announcementSellerEmail = bucketAnnouncementSellerEmail();
  const { rows: [announcementShipping] } = await pool.query<{ present: boolean }>(`SELECT EXISTS(
      SELECT 1 FROM seller_shipping_profiles s JOIN collector_profiles p ON p.id=s.member_id
      WHERE lower(trim(p.email))=lower(trim($1)) AND s.return_address IS NOT NULL AND s.parcel IS NOT NULL
    ) AS present`, [announcementSellerEmail]);
  return {
    ready: true as const,
    enabled: bucketAnnouncementMonitorEnabled(),
    lastRun: run?.summary ?? null,
    ownerShippingProfilePresent: Boolean(shipping?.present),
    announcementSellerEmail,
    announcementSellerShippingProfilePresent: Boolean(announcementShipping?.present),
    sources: BUCKET_ANNOUNCEMENT_SOURCES.map(source => source.domain),
  };
}

function safeError(error: unknown): string {
  return error instanceof Error ? error.message.slice(0, 300) : "unknown error";
}

async function mapConcurrent<T>(
  items: T[],
  limit: number,
  work: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      await work(items[index]!);
    }
  }));
}

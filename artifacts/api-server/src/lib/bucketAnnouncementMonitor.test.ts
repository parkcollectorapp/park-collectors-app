import assert from "node:assert/strict";
import { after, test } from "node:test";
import {
  evaluateBucketAnnouncement,
  runBucketAnnouncementMonitor,
  type BucketAnnouncementMonitorDependencies,
} from "./bucketAnnouncementMonitor";
import {
  BUCKET_ANNOUNCEMENT_SOURCES,
  extractRetailPriceCents,
  type BucketAnnouncementArticle,
} from "./bucketAnnouncementSources";

const now = new Date("2026-12-28T17:00:00.000Z");
const oldEnabled = process.env.BUCKET_ANNOUNCE_ENABLED;
const source = BUCKET_ANNOUNCEMENT_SOURCES[0]!;
const newBucket: BucketAnnouncementArticle = {
  source,
  url: "https://disneyparksblog.com/parks/new-spider-man-popcorn-bucket/",
  title: "New Spider-Man Popcorn Bucket debuts at Disney California Adventure",
  summary: "The brand-new Spider-Man Popcorn Bucket debuts at Disney California Adventure on December 28, 2026 and is available for $24.99.",
  sourceImageUrl: "https://disneyparksblog.com/images/spider-man-bucket.jpg",
};

function fakeDependencies(overrides: Partial<BucketAnnouncementMonitorDependencies> = {}) {
  let writes = 0;
  let sent: Array<{ email: string; release: unknown }> = [];
  const dependencies: BucketAnnouncementMonitorDependencies = {
    pollSource: async candidateSource => candidateSource.domain === source.domain ? [newBucket] : [],
    fetchArticle: async article => article,
    hasArticleUrl: async () => false,
    hasLoggedName: async () => false,
    isCataloged: async () => false,
    queuedEmailRecipientCount: async () => 3,
    persist: async () => {
      writes++;
      return { status: "published", bucketId: "auto-buckets-example", listingId: 12, emailedMembersQueued: 3, detail: "" };
    },
    persistError: async () => { writes++; },
    sendEmail: async (email, release) => { sent.push({ email, release }); },
    ...overrides,
  };
  return {
    dependencies,
    writes: () => writes,
    sent: () => sent,
  };
}

after(() => {
  if (oldEnabled === undefined) delete process.env.BUCKET_ANNOUNCE_ENABLED;
  else process.env.BUCKET_ANNOUNCE_ENABLED = oldEnabled;
});

test("a reported re-release is rejected before candidate publication", () => {
  const evaluation = evaluateBucketAnnouncement({
    ...newBucket,
    summary: "The previously released Spider-Man Popcorn Bucket returns to Disney California Adventure on December 28, 2026.",
  }, now);
  assert.equal(evaluation.status, "skipped_rerelease");
  assert.equal(evaluation.candidate, null);
});

test("an article URL already in the log is skipped without fetching or writing", async () => {
  let fetched = 0;
  const fake = fakeDependencies({
    hasArticleUrl: async () => true,
    fetchArticle: async article => { fetched++; return article; },
  });
  process.env.BUCKET_ANNOUNCE_ENABLED = "true";
  const result = await runBucketAnnouncementMonitor({ dryRun: true, now }, fake.dependencies);
  assert.equal(result.skipped.skipped_duplicate, 1);
  assert.equal(fetched, 0);
  assert.equal(fake.writes(), 0);
});

test("retail price extraction returns only one clearly stated price", () => {
  assert.equal(extractRetailPriceCents("The bucket is available for $24.99 at the park."), 2499);
  assert.equal(extractRetailPriceCents("The bucket is debuting this week; price has not been announced."), null);
  assert.equal(extractRetailPriceCents("It costs $24.99 at Disneyland and costs $29.99 overseas."), null);
});

test("a stated retail price produces a listing price exactly $20 higher", () => {
  const evaluation = evaluateBucketAnnouncement(newBucket, now);
  assert.equal(evaluation.status, "candidate");
  assert.equal(evaluation.retailPriceCents, 2499);
  assert.equal(evaluation.listingPriceCents, 4499);
});

test("dry-run detects an announcement and queues no database changes", async () => {
  process.env.BUCKET_ANNOUNCE_ENABLED = "true";
  const fake = fakeDependencies();
  const result = await runBucketAnnouncementMonitor({ dryRun: true, now }, fake.dependencies);
  assert.equal(result.status, "completed");
  assert.equal(result.checked["disneyparksblog.com"], 1);
  assert.equal(result.newAnnouncements.length, 1);
  assert.equal(result.newAnnouncements[0]?.listingPriceCents, 4499);
  assert.equal(result.newAnnouncements[0]?.emailedMembersQueued, 3);
  assert.equal(fake.writes(), 0);
  assert.deepEqual(fake.sent(), []);
});

test("dry-run testEmail sends one sample only to the requested recipient", async () => {
  process.env.BUCKET_ANNOUNCE_ENABLED = "true";
  const fake = fakeDependencies();
  const result = await runBucketAnnouncementMonitor({
    dryRun: true, testEmail: "owner@example.com", now,
  }, fake.dependencies);
  assert.equal(fake.writes(), 0);
  assert.equal(fake.sent().length, 1);
  assert.equal(fake.sent()[0]?.email, "owner@example.com");
  assert.match(JSON.stringify(fake.sent()[0]?.release), /"sample":true/);
  assert.equal(result.errors.length, 0);
});

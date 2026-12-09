import assert from "node:assert/strict";
import { mock, test } from "node:test";

const statements: Array<{ sql: string; values: unknown[] }> = [];
let existingCatalogItem = false;
let insertedCatalogItems = 0;
let enqueuedAlerts = 0;
const client = {
  query: async (sql: string, values: unknown[] = []) => {
    statements.push({ sql, values });
    if (sql.startsWith("SELECT status FROM release_research_findings")) return { rows: [{ status: "pending" }], rowCount: 1 };
    if (sql.startsWith("SELECT 1 FROM buckets")) {
      return { rows: existingCatalogItem ? [{ "?column?": 1 }] : [], rowCount: existingCatalogItem ? 1 : 0 };
    }
    if (sql.startsWith("INSERT INTO buckets")) {
      insertedCatalogItems++;
      existingCatalogItem = true;
      return { rows: [], rowCount: 1 };
    }
    if (sql.startsWith("INSERT INTO reference_catalog_additions")) return { rows: [], rowCount: 1 };
    if (sql.startsWith("INSERT INTO member_notification_events")) {
      enqueuedAlerts++;
      return { rows: [], rowCount: 1 };
    }
    return { rows: [], rowCount: 1 };
  },
  release() {},
};
mock.module("@workspace/db", { namedExports: { pool: { connect: async () => client } } });

const { publishVerifiedFinding } = await import("./releaseResearchPublisher");
const now = new Date("2026-12-09T17:00:00Z");

const finding = {
  id: "finding-1",
  url: "https://disneyparksblog.com/parks/figment-pin-release",
  title: "2026 EPCOT Figment Holiday Popcorn Bucket debuts",
  summary: "The brand-new design will be available December 15, 2026 at EPCOT.",
  sourceImageUrl: null,
};

test("publishes an official verified release once and queues alerts for opted-in completed profiles", async () => {
  const result = await publishVerifiedFinding(finding, { now });
  assert.equal(result.published, true);
  assert.match(result.itemId ?? "", /^auto-buckets-/);
  const insert = statements.find(entry => entry.sql.startsWith("INSERT INTO buckets"));
  assert.ok(insert);
  assert.equal(insert.values[1], "2026 EPCOT Figment Holiday Popcorn Bucket");
  assert.equal(insert.values[3], "2026-12-15");
  const alerts = statements.find(entry => entry.sql.startsWith("INSERT INTO member_notification_events"));
  assert.ok(alerts);
  assert.match(alerts.sql, /group_confirmed=true/);
  assert.match(alerts.sql, /CASE WHEN release_emails THEN 'pending' ELSE 'skipped' END/);
  assert.match(alerts.sql, /ON CONFLICT\(id\) DO NOTHING/);
  assert.equal(enqueuedAlerts, 1);
});

test("does not duplicate an exact catalog match", async () => {
  const result = await publishVerifiedFinding({ ...finding, id: "finding-2" }, { now });
  assert.equal(result.published, false);
  assert.equal(insertedCatalogItems, 1);
  assert.equal(enqueuedAlerts, 1);
});

test("publishes non-bucket releases into their separate reference category", async () => {
  const result = await publishVerifiedFinding({
    id: "finding-pin",
    url: "https://disneyparksblog.com/parks/figment-pin-release",
    title: "2026 EPCOT Figment Holiday Mystery Pin Set debuts",
    summary: "The brand-new pin set will be available December 15, 2026 at EPCOT for $19.99.",
    sourceImageUrl: null,
  }, { now });
  assert.equal(result.published, true);
  const insert = statements.filter(entry => entry.sql.startsWith("INSERT INTO reference_catalog_additions")).at(-1);
  assert.ok(insert);
  assert.equal(insert.values[1], "pins");
  assert.equal(insert.values[6], "2026-12-15");
  assert.equal(insert.values[7], "announced");
  assert.equal(insert.values[8], "2026-12-09");
});

test("does not access storage for a secondary-source report", async () => {
  const before = statements.length;
  const result = await publishVerifiedFinding({
    ...finding, id: "finding-3", url: "https://wdwnt.com/new-figment-bucket",
  }, { now });
  assert.equal(result.published, false);
  assert.equal(statements.length, before);
});

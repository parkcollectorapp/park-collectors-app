import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, mock, test } from "node:test";
import express, { type Request } from "express";
import { pool as realPool } from "@workspace/db";
import { referenceCatalogItems } from "@workspace/api-zod/reference-catalog";

const client = await realPool.connect();
const query = (sql: string, values?: unknown[]) => {
  if (sql === "BEGIN") return client.query("SAVEPOINT release_report_route");
  if (sql === "COMMIT") return client.query("RELEASE SAVEPOINT release_report_route");
  if (sql === "ROLLBACK") return client.query("ROLLBACK TO SAVEPOINT release_report_route");
  return client.query(sql, values);
};
mock.module("@workspace/db", { namedExports: {
  pool: { query, connect: async () => ({ query, release: () => {} }) },
} });
mock.module(new URL("../lib/collectorAccess.ts", import.meta.url).href, { namedExports: {
  currentUserId: (req: Request) => req.get("x-test-member") ?? null,
  getAdminEmail: async (req: Request) => req.get("x-test-owner") === "yes" ? "owner@example.com" : null,
} });

const { default: router } = await import("./referenceReleaseReports");
const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.log = { error: () => {} } as unknown as Request["log"];
  next();
});
app.use(router);
const server = createServer(app);
const member = `release-report-test-${randomUUID()}`;
const item = referenceCatalogItems[0];
let base = "";

before(async () => {
  await client.query("BEGIN");
  await client.query(`INSERT INTO collector_profiles(id,name,email,phone,group_confirmed,member_type)
    VALUES($1,'Release report test',$2,'',true,'Collector')`, [member, `${member}@example.com`]);
  await client.query(
    "INSERT INTO reference_collections(member_id,item_id,category) VALUES($1,$2,$3)",
    [member, item.id, item.category],
  );
  await client.query(
    "INSERT INTO reference_wishlists(member_id,item_id,category) VALUES($1,$2,$3)",
    [member, item.id, item.category],
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});

after(async () => {
  server.close();
  await once(server, "close");
  await client.query("ROLLBACK");
  client.release();
  await realPool.end();
});

async function request(path: string, body?: unknown, owner = false, signedIn = true) {
  return fetch(`${base}${path}`, {
    method: body ? "POST" : "GET",
    headers: {
      "content-type": "application/json",
      ...(signedIn ? { "x-test-member": member } : {}),
      ...(owner ? { "x-test-owner": "yes" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

test("release reports require a signed-in, completed collector profile and owner access", async () => {
  assert.equal((await request("/collectors/reference-release-reports", {}, false, false)).status, 401);
  assert.equal((await request("/collectors/admin/reference-release-reports")).status, 403);
  assert.equal((await request("/collectors/admin/reference-release-reports", undefined, false, false)).status, 401);
  assert.equal((await request("/collectors/reference-release-reports", {
    category: item.category,
    itemId: item.id,
    issueType: "source",
    evidence: { sourceUrl: "https://spoofed.example/" },
  })).status, 400);
  assert.equal((await request("/collectors/admin/reference-release-reports", undefined, true)).status, 200);
});

test("reports capture canonical source evidence and owner review preserves both saved lists", async () => {
  const body = { category: item.category, itemId: item.id, issueType: "release-date", details: "Please check the listed date." };
  const response = await request("/collectors/reference-release-reports", body);
  assert.equal(response.status, 201);
  const saved = await response.json() as {
    id: string; status: string; evidence: { sourceUrl: string; sourceTitle: string; name: string; additionalSources: unknown[] };
  };
  assert.equal(saved.status, "pending");
  assert.equal(saved.evidence.sourceUrl, item.sourceUrl);
  assert.equal(saved.evidence.sourceTitle, item.sourceTitle);
  assert.equal(saved.evidence.name, item.name);
  assert.deepEqual(saved.evidence.additionalSources, item.additionalSources ?? []);
  assert.equal((await request("/collectors/reference-release-reports", body)).status, 409);

  const queueResponse = await request("/collectors/admin/reference-release-reports", undefined, true);
  assert.equal(queueResponse.headers.get("cache-control"), "private, no-store");
  const queue = await queueResponse.json() as { id: string }[];
  assert.ok(queue.some(report => report.id === saved.id));
  assert.equal((await request(`/collectors/admin/reference-release-reports/${saved.id}/review`, { status: "resolved" })).status, 403);

  const reviewed = await request(
    `/collectors/admin/reference-release-reports/${saved.id}/review`,
    { status: "resolved", reviewNote: "Verified against the source." },
    true,
  );
  assert.equal(reviewed.status, 200);
  assert.deepEqual(await reviewed.json(), {
    reportId: saved.id,
    status: "resolved",
    reviewedAt: (await client.query<{ reviewed_at: Date }>(
      "SELECT reviewed_at FROM reference_release_reports WHERE id=$1",
      [saved.id],
    )).rows[0].reviewed_at.toISOString(),
  });
  assert.equal((await request(`/collectors/admin/reference-release-reports/${saved.id}/review`, { status: "resolved" }, true)).status, 409);

  const { rows: owned } = await client.query(
    "SELECT item_id,category FROM reference_collections WHERE member_id=$1 AND item_id=$2",
    [member, item.id],
  );
  const { rows: wished } = await client.query(
    "SELECT item_id,category FROM reference_wishlists WHERE member_id=$1 AND item_id=$2",
    [member, item.id],
  );
  assert.deepEqual(owned, [{ item_id: item.id, category: item.category }]);
  assert.deepEqual(wished, [{ item_id: item.id, category: item.category }]);
});

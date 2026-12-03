import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, before, mock, test } from "node:test";
import express, { type Request } from "express";
import { pool as realPool } from "@workspace/db";

// All writes remain in one outer transaction, including route COMMITs.
const client = await realPool.connect();
const query = (sql: string, values?: unknown[]) => {
  if (sql === "BEGIN") return client.query("SAVEPOINT discovery_route");
  if (sql === "COMMIT") return client.query("RELEASE SAVEPOINT discovery_route");
  if (sql === "ROLLBACK") return client.query("ROLLBACK TO SAVEPOINT discovery_route");
  return client.query(sql, values);
};
mock.module("@workspace/db", { namedExports: {
  pool: { query, connect: async () => ({ query, release: () => {} }) },
} });
mock.module(new URL("../lib/collectorAccess.ts", import.meta.url).href, { namedExports: {
  currentUserId: (req: Request) => req.get("x-test-member") ?? null,
  getAdminEmail: async (req: Request) => req.get("x-test-owner") === "yes" ? "owner@example.com" : null,
} });
mock.module(new URL("../lib/memberNotifications.ts", import.meta.url).href, { namedExports: {
  kickMemberNotifications: () => {},
} });

const { default: router } = await import("./catalogItemDiscoveries");
const { default: publicReferenceCatalogRouter } = await import("./publicReferenceCatalog");
const app = express();
app.use(express.json());
app.use((req, _res, next) => {
  req.log = { error: () => {} } as unknown as Request["log"];
  next();
});
app.use(publicReferenceCatalogRouter);
app.use(router);
const server = createServer(app);
const member = `discovery-test-${randomUUID()}`;
let base = "";
const source = `https://example.com/${randomUUID()}`;
const pendingIds: string[] = [];

before(async () => {
  await client.query("BEGIN");
  await client.query(`INSERT INTO collector_profiles(id,name,email,phone,group_confirmed,member_type)
    VALUES($1,'Discovery test',$2,'',true,'Collector')`, [member, `${member}@example.com`]);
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
    headers: { "content-type": "application/json", ...(signedIn ? { "x-test-member": member } : {}),
      ...(owner ? { "x-test-owner": "yes" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
}
const submission = (category = "pins", suffix = randomUUID()) => ({
  category, itemName: `Test park collectible ${suffix}`, year: 2026, park: "Magic Kingdom",
  visualDescription: "A red park collectible.", sourceTitle: "Park release report",
  sourceUrl: `${source}/${suffix}`, sourceSnippet: "Sold at Magic Kingdom.",
});

test("submission requires sign-in and a secure source; the owner queue is private", async () => {
  assert.equal((await request("/collectors/catalog-discoveries", submission(), false, false)).status, 401);
  assert.equal((await request("/collectors/admin/catalog-discoveries")).status, 403);
  assert.equal((await request("/collectors/catalog-discoveries", {
    ...submission(), sourceUrl: "http://example.com/item",
  })).status, 400);
});

test("a discovery stays private until approval and a duplicate pending source is rejected", async () => {
  const body = submission();
  const response = await request("/collectors/catalog-discoveries", body);
  assert.equal(response.status, 201);
  const item = await response.json() as { id: string; status: string };
  assert.equal(item.status, "pending");
  pendingIds.push(item.id);
  assert.equal((await request("/collectors/catalog-discoveries", body)).status, 409);
  const { rows } = await client.query("SELECT id FROM reference_catalog_additions WHERE name=$1", [body.itemName]);
  assert.equal(rows.length, 0);
  const queued = await (await request("/collectors/admin/catalog-discoveries", undefined, true)).json() as { id: string }[];
  assert.ok(queued.some(row => row.id === item.id));
});

test("approval atomically publishes a reference item and adds it to the submitting collector", async () => {
  const id = pendingIds[0];
  const response = await request(`/collectors/admin/catalog-discoveries/${id}/review`, { status: "approved" }, true);
  assert.equal(response.status, 200);
  const reviewed = await response.json() as { itemId: string };
  const { rows } = await client.query(`SELECT a.id,c.member_id FROM reference_catalog_additions a
    JOIN reference_collections c ON c.item_id=a.id WHERE a.id=$1`, [reviewed.itemId]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].member_id, member);
  const publicResponse = await fetch(`${base}/collectors/reference-catalog/additions`);
  assert.equal(publicResponse.status, 200);
  const additions = await publicResponse.json() as { id: string }[];
  assert.ok(additions.some(item => item.id === reviewed.itemId));
  assert.equal((await request(`/collectors/admin/catalog-discoveries/${id}/review`, { status: "approved" }, true)).status, 409);
});

test("bucket approval creates catalog ownership and decline never publishes", async () => {
  const body = submission("buckets");
  const saved = await (await request("/collectors/catalog-discoveries", body)).json() as { id: string };
  const approved = await request(`/collectors/admin/catalog-discoveries/${saved.id}/review`, { status: "approved" }, true);
  assert.equal(approved.status, 200);
  const { itemId } = await approved.json() as { itemId: string };
  const { rows } = await client.query(`SELECT b.name,s.owned FROM buckets b
    JOIN bucket_states s ON s.bucket_id=b.id WHERE b.id=$1 AND s.member_id=$2`, [itemId, member]);
  assert.equal(rows[0].name, body.itemName);
  assert.equal(rows[0].owned, true);
  const declined = await (await request("/collectors/catalog-discoveries", submission())).json() as { id: string };
  const decision = await request(`/collectors/admin/catalog-discoveries/${declined.id}/review`,
    { status: "rejected", reviewNote: "Not sold at a park." }, true);
  assert.equal(decision.status, 200);
  assert.equal((await decision.json() as { itemId: string | null }).itemId, null);
});

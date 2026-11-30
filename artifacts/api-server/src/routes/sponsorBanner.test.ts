import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { mock, test, before, after } from "node:test";
import express, { type Request } from "express";

const stored = {
  headline: "Collector event",
  message: "Meet nearby collectors.",
  imageUrl: "",
  linkUrl: "https://example.com/event",
  linkLabel: "Details",
  active: true,
};
const pool = {
  query: async (sql: string, values?: unknown[]) => {
    if (sql.includes("INSERT INTO owner_sponsor_banner")) return { rows: [stored] };
    if (sql.includes("SELECT headline")) return { rows: [stored] };
    return { rows: [] };
  },
};
mock.module("@workspace/db", { namedExports: { pool } });
mock.module(new URL("../lib/collectorAccess.ts", import.meta.url).href, { namedExports: {
  currentUserId: (req: Request) => req.get("x-test-member") ?? null,
  getAdminEmail: async (req: Request) => req.get("x-test-owner") === "yes" ? "owner@example.com" : null,
} });

const { default: router } = await import("./sponsorBanner");
const app = express();
app.use(express.json());
app.use(router);
const server = createServer(app);
let base = "";

before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
after(async () => {
  server.close();
  await once(server, "close");
});

const payload = { ...stored };
const request = (path: string, method = "GET", body?: unknown, owner = false) => fetch(`${base}${path}`, {
  method,
  headers: { ...(body ? { "content-type": "application/json" } : {}), "x-test-member": "member-1",
    ...(owner ? { "x-test-owner": "yes" } : {}) },
  body: body ? JSON.stringify(body) : undefined,
});

test("sponsor content is public, updates require owner access, and destinations must use HTTPS", async () => {
  const publicResponse = await request("/collectors/sponsor-banner");
  assert.equal(publicResponse.status, 200);
  assert.equal((await publicResponse.json() as typeof stored).headline, stored.headline);

  assert.equal((await request("/collectors/admin/sponsor-banner", "PUT", payload)).status, 403);
  assert.equal((await request("/collectors/admin/sponsor-banner", "PUT", {
    ...payload, linkUrl: "javascript:alert(1)",
  }, true)).status, 400);

  const saved = await request("/collectors/admin/sponsor-banner", "PUT", payload, true);
  assert.equal(saved.status, 200);
  assert.equal((await saved.json() as typeof stored).active, true);
});

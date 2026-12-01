import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { mock, test, before, after } from "node:test";
import express, { type Request } from "express";

const stored = {
  headline: "Disney World Vacations",
  message: "Plan your Walt Disney World vacation with Here We Go Vacations.",
  imageUrl: "/sponsor/here-we-go-vacations.jpg",
  videoUrl: "/api/storage/public-objects/sponsor-videos/here-we-go-vacations-disney-world-720p.mp4",
  linkUrl: "https://www.herewegovacations.com/disney-family-trips",
  linkLabel: "Explore Disney trips",
  active: true,
};
let persisted: typeof stored | null = null;
const queryCalls: string[] = [];
const pool = {
  query: async (sql: string, values?: unknown[]) => {
    queryCalls.push(sql);
    if (sql.includes("ON CONFLICT (id) DO NOTHING")) {
      persisted ??= { ...stored };
      return { rows: persisted ? [persisted] : [] };
    }
    if (sql.includes("ON CONFLICT (id) DO UPDATE")) {
      const [headline, message, imageUrl, linkUrl, linkLabel, active] = values as [string, string, string, string, string, boolean];
      persisted = {
        headline, message, imageUrl, linkUrl, linkLabel, active,
        videoUrl: headline === stored.headline && imageUrl === stored.imageUrl ? stored.videoUrl : "",
      };
      return { rows: [persisted] };
    }
    if (sql.includes("SELECT headline")) return { rows: persisted ? [persisted] : [] };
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

test("seeds the Here We Go ad only when absent and keeps it publicly visible", async () => {
  const publicResponse = await request("/collectors/sponsor-banner");
  assert.equal(publicResponse.status, 200);
  assert.deepEqual(await publicResponse.json(), stored);
  assert.equal(queryCalls.filter((sql) => sql.includes("ON CONFLICT (id) DO NOTHING")).length, 1);
});

test("owner edits accept a local sponsor logo but destinations remain HTTPS-only", async () => {
  assert.equal((await request("/collectors/admin/sponsor-banner", "PUT", payload)).status, 403);
  assert.equal((await request("/collectors/admin/sponsor-banner", "PUT", {
    ...payload, linkUrl: "javascript:alert(1)",
  }, true)).status, 400);
  assert.equal((await request("/collectors/admin/sponsor-banner", "PUT", {
    ...payload, imageUrl: "//example.com/unsafe.jpg",
  }, true)).status, 400);
  assert.equal((await request("/collectors/admin/sponsor-banner", "PUT", {
    ...payload, imageUrl: "/unsafe/video.mp4",
  }, true)).status, 400);

  const saved = await request("/collectors/admin/sponsor-banner", "PUT", payload, true);
  assert.equal(saved.status, 200);
  assert.equal((await saved.json() as typeof stored).active, true);
});

test("owner can disable the default ad without it being re-seeded", async () => {
  assert.equal((await request("/collectors/admin/sponsor-banner", "PUT", {
    ...stored,
    active: false,
  }, true)).status, 200);
  const response = await request("/collectors/sponsor-banner");
  assert.equal((await response.json() as typeof stored).active, false);
});

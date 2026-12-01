import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { mock, test, before, after } from "node:test";
import express, { type Request } from "express";

const searchPublicObject = mock.fn(async () => ({ name: "sponsor-video" }));
const downloadObject = mock.fn(async () => new Response(Buffer.from("video-bytes"), {
  status: 200,
  headers: { "Content-Type": "video/mp4", "Cache-Control": "private, max-age=86400" },
}));
mock.module("../lib/objectStorage.ts", { namedExports: {
  ObjectStorageService: class {
    searchPublicObject = searchPublicObject;
    downloadObject = downloadObject;
  },
} });
mock.module("@workspace/db", { namedExports: {
  db: { select: () => ({ from: () => ({ where: async () => [] }) }) },
  collectorProfilesTable: { id: "id", groupConfirmed: "groupConfirmed" },
  pool: { query: async () => ({ rows: [] }) },
} });
mock.module("../lib/collectorAccess.ts", { namedExports: {
  currentUserId: (_req: Request) => null,
} });

const { default: router } = await import("./bucketPhotos");
const { termsAccess } = await import("../middlewares/termsAccess");
const { memberSuspension } = await import("../middlewares/memberSuspension");
const { collectorProfileAccess } = await import("../lib/collectorProfileAccess");
const app = express();
app.use(memberSuspension, termsAccess, collectorProfileAccess, router);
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

test("allows public reads of only the approved sponsor video assets", async () => {
  for (const videoPath of [
    "sponsor-videos/here-we-go-vacations-disney-world-720p.mp4",
    "sponsor-videos/here-we-go-vacations-background.mp4",
  ]) {
    const response = await fetch(`${base}/storage/public-objects/${videoPath}`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "video/mp4");
    assert.equal(response.headers.get("cache-control"), "public, max-age=86400");
    assert.equal(await response.text(), "video-bytes");
  }
  assert.equal(searchPublicObject.mock.callCount(), 2);
});

test("keeps catalog photos behind collector sign-in", async () => {
  const response = await fetch(`${base}/storage/public-objects/bucket-photos/1.jpg`);
  assert.equal(response.status, 401);
  assert.equal(searchPublicObject.mock.callCount(), 2);
});

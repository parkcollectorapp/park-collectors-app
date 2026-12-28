import assert from "node:assert/strict";
import { once } from "node:events";
import { after, mock, test } from "node:test";
import { createServer } from "node:http";
import { Readable } from "node:stream";
import express from "express";
import * as actualDb from "@workspace/db";

const listing = {
  id: 73, bucket_id: "bucket-public-73", bucket_name: "Photo fixture bucket",
  park: "Magic Kingdom",
  product_category: "bucket", sale_unit: "single", item_count: 1,
  item_title: null, listing_title: "Custom listing title seller@example.com", reference_item_id: null, photo_source: "upload",
  photo_ids: ["11111111-1111-4111-8111-111111111111"], catalog_image_url: null, content_type: "image/jpeg",
  seller_name: "Public seller", price: "42.00", seller_zip: "30301", type: "sale",
  quantity_available: 1, bundle_eligible: true, created_at: new Date("2026-11-01T12:00:00.000Z"),
  view_count: 0, is_favorited: false, notes: "Contact seller@example.com or call 404-555-1212", condition: "Good",
};
const announcedListing = {
  ...listing, id: 75, bucket_id: "bucket-announcement-75", bucket_name: "Announced bucket",
  photo_source: "catalog", photo_ids: [], catalog_image_url: "https://cdn.example.invalid/announced-bucket.jpg",
  is_bucket_announcement_listing: true, created_at: new Date("2026-12-28T12:00:00.000Z"),
};

mock.module("@workspace/db", { namedExports: { ...actualDb, pool: { query: async () => ({ rows: [
  listing,
  { ...listing, id: 74, type: "trade", bucket_name: "Trading pin", listing_title: null },
  announcedListing,
] }) } } });
mock.module(new URL("../lib/catalogDesignStore.ts", import.meta.url).href, {
  namedExports: { loadCatalogDesigns: async () => ({ canonicalDesignId: (id: string) => id }) },
});
mock.module(new URL("../lib/collectorAccess.ts", import.meta.url).href, {
  namedExports: { currentUserId: () => null, isAdminEmail: () => false },
});
const originalPhoto = { createReadStream: () => Readable.from(["original-photo"]) };
const thumbnailPhoto = { createReadStream: () => Readable.from(["thumbnail-photo"]) };
mock.module(new URL("../lib/objectStorage.ts", import.meta.url).href, {
  namedExports: { ObjectStorageService: class { async getObjectEntityFile() { return originalPhoto; } } },
});
mock.module(new URL("../lib/listingPhotoVariants.ts", import.meta.url).href, {
  namedExports: { getOrCreateListingThumbnail: async () => thumbnailPhoto },
});

after(() => mock.restoreAll());

test("public marketplace includes trade listings and returns safe listing details, ZIP and park", async () => {
  const { default: routes } = await import("./publicMarketplace");
  const app = express();
  app.use(express.json());
  app.use("/api/marketplace", routes);
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/marketplace/listings`);
    assert.equal(response.status, 200);
    const results = await response.json() as Array<Record<string, unknown>>;
    const [result, tradeListing, announced] = results;
    assert.equal(results.length, 3);
    assert.equal(result.type, "sale");
    assert.equal(tradeListing.type, "trade");
    assert.equal(tradeListing.bucketName, "Trading pin");
    assert.equal(result.sellerZip, "30301");
    assert.equal(result.park, "Magic Kingdom");
    assert.equal(result.listingTitle, "Custom listing title [email hidden]");
    assert.equal(result.notes, "Contact [email hidden] or call [phone hidden]");
    assert.deepEqual(result.photoUrls, ["/api/marketplace/listing-photos/11111111-1111-4111-8111-111111111111"]);
    assert.equal(announced.bucketName, "Announced bucket");
    assert.deepEqual(announced.photoUrls, ["https://cdn.example.invalid/announced-bucket.jpg"]);
    assert.equal("sellerEmail" in result, false);
    assert.equal("sellerPhone" in result, false);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
  }
});

test("public marketplace serves a smaller cached image for card requests", async () => {
  const { default: routes } = await import("./publicMarketplace");
  const app = express();
  app.use(express.json());
  app.use("/api/marketplace", routes);
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    const base = `http://127.0.0.1:${address.port}/api/marketplace/listing-photos/11111111-1111-4111-8111-111111111111`;
    const thumbnailResponse = await fetch(`${base}?variant=thumbnail`);
    assert.equal(thumbnailResponse.status, 200);
    assert.equal(thumbnailResponse.headers.get("content-type"), "image/webp");
    assert.equal(thumbnailResponse.headers.get("cache-control"), "public, max-age=3600");
    assert.equal(await thumbnailResponse.text(), "thumbnail-photo");

    const fullResponse = await fetch(base);
    assert.equal(fullResponse.status, 200);
    assert.equal(fullResponse.headers.get("content-type"), "image/jpeg");
    assert.equal(fullResponse.headers.get("cache-control"), "public, max-age=300");
    assert.equal(await fullResponse.text(), "original-photo");
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
  }
});

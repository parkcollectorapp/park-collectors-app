import assert from "node:assert/strict";
import { once } from "node:events";
import { after, mock, test } from "node:test";
import { createServer } from "node:http";
import express from "express";
import * as actualDb from "@workspace/db";

const listing = {
  id: 73, bucket_id: "bucket-public-73", bucket_name: "Photo fixture bucket",
  park: "Magic Kingdom",
  product_category: "bucket", sale_unit: "single", item_count: 1,
  item_title: null, listing_title: "Private seller title", reference_item_id: null, photo_source: "upload",
  photo_ids: ["11111111-1111-4111-8111-111111111111"], catalog_image_url: null,
  seller_name: "Public seller", price: "42.00", seller_zip: "30301",
  quantity_available: 1, bundle_eligible: true, created_at: new Date("2026-11-01T12:00:00.000Z"),
  view_count: 0, is_favorited: false, notes: "", condition: "Good",
};

mock.module("@workspace/db", { namedExports: { ...actualDb, pool: { query: async () => ({ rows: [listing] }) } } });
mock.module(new URL("../lib/catalogDesignStore.ts", import.meta.url).href, {
  namedExports: { loadCatalogDesigns: async () => ({ canonicalDesignId: (id: string) => id }) },
});
mock.module(new URL("../lib/collectorAccess.ts", import.meta.url).href, {
  namedExports: { currentUserId: () => null, isAdminEmail: () => false },
});

after(() => mock.restoreAll());

test("public marketplace returns the ship-from ZIP and catalog park for filtering", async () => {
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
    const [result] = await response.json() as Array<Record<string, unknown>>;
    assert.equal(result.sellerZip, "30301");
    assert.equal(result.park, "Magic Kingdom");
    assert.deepEqual(result.photoUrls, ["/api/marketplace/listing-photos/11111111-1111-4111-8111-111111111111"]);
    assert.equal("listingTitle" in result, false, "custom seller titles stay off public marketplace responses");
    assert.equal("sellerEmail" in result, false);
    assert.equal("sellerPhone" in result, false);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
  }
});

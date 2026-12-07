import assert from "node:assert/strict";
import { test } from "node:test";
import { MarketplaceError } from "./marketplacePolicy";
import { createMarketplaceBundleToken, verifyMarketplaceBundleLink } from "./marketplaceBundleLinks";

const secret = "test-only-bundle-link-signing-secret";
const rows = [
  {
    id: 3, member_id: "seller-1", seller_zip: "30117", price: "20.00", review_version: 2,
    created_at: new Date("2026-11-10T00:00:00Z"), photo_source: "catalog", photo_ids: [],
    review_status: "approved", status: "listed", quantity_available: 1, type: "sale",
    bundle_eligible: true, seller_name: "Seller",
  },
  {
    id: 8, member_id: "seller-1", seller_zip: "30117", price: "15.00", review_version: 4,
    created_at: new Date("2026-11-10T00:00:00Z"), photo_source: "catalog", photo_ids: [],
    review_status: "approved", status: "listed", quantity_available: 2, type: "both",
    bundle_eligible: true, seller_name: "Seller",
  },
];

function sqlWith(currentRows: typeof rows) {
  return { query: async () => ({ rows: currentRows }) };
}

test("seller bundle token preserves custom item prices in canonical listing order", async () => {
  const token = await createMarketplaceBundleToken(sqlWith(rows) as never, "seller-1", [
    { listingId: 8, priceCents: 1025 },
    { listingId: 3, priceCents: 1250 },
  ], secret);
  const verified = await verifyMarketplaceBundleLink(sqlWith(rows) as never, token, secret);
  assert.deepEqual(verified.listingIds, [3, 8]);
  assert.deepEqual(verified.items, [
    { listingId: 3, priceCents: 1250 },
    { listingId: 8, priceCents: 1025 },
  ]);
  assert.equal(verified.sellerName, "Seller");
});

test("bundle tokens reject tampering and listing changes", async () => {
  const token = await createMarketplaceBundleToken(sqlWith(rows) as never, "seller-1", [
    { listingId: 3, priceCents: 1200 },
    { listingId: 8, priceCents: 1000 },
  ], secret);
  const [payload, sig] = token.split(".");
  await assert.rejects(
    () => verifyMarketplaceBundleLink(sqlWith(rows) as never, `${payload.slice(0, -1)}A.${sig}`, secret),
    MarketplaceError,
  );
  const changed = rows.map((row, index) => index === 0 ? { ...row, price: "21.00" } : row);
  await assert.rejects(
    () => verifyMarketplaceBundleLink(sqlWith(changed) as never, token, secret),
    (error: unknown) => error instanceof MarketplaceError && error.status === 409,
  );
});

test("seller can only create a bundle from their own approved listings", async () => {
  await assert.rejects(
    () => createMarketplaceBundleToken(sqlWith(rows) as never, "someone-else", [
      { listingId: 3, priceCents: 1200 },
      { listingId: 8, priceCents: 1000 },
    ], secret),
    (error: unknown) => error instanceof MarketplaceError && error.status === 409,
  );
});

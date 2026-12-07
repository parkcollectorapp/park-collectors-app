import assert from "node:assert/strict";
import { test } from "node:test";
import { MarketplaceError } from "./marketplacePolicy";
import {
  createMarketplaceBundleRequest, createMarketplaceBundleToken, decideMarketplaceBundleRequest,
  updateMarketplaceBundleRequest, verifyMarketplaceBundleLink,
} from "./marketplaceBundleLinks";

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

function persistentSql(currentRows: typeof rows) {
  let saved: Record<string, any> | null = null;
  return {
    get saved() { return saved; },
    query: async (query: string, params: any[] = []) => {
      if (query.includes("SELECT l.*")) return { rows: currentRows };
      if (query.includes("INSERT INTO marketplace_bundle_links")) {
        saved = {
          id: 42, seller_id: params[0], items: JSON.parse(params[1]), status: "pending",
          buyer_note: "", version: 1, created_at: new Date("2026-12-01T00:00:00Z"),
          updated_at: new Date("2026-12-01T00:00:00Z"),
        };
        return { rows: [saved] };
      }
      if (query.includes("SELECT r.id,r.seller_id")) {
        return { rows: saved ? [{ ...saved, seller_name: "Seller" }] : [] };
      }
      if (query.includes("SELECT items,status,version")) {
        return { rows: saved && saved.id === params[0] && saved.seller_id === params[1] ? [saved] : [] };
      }
      if (query.includes("SET items=$3::jsonb")) {
        if (!saved || saved.version !== params[3] || saved.status !== "changes_requested") return { rows: [] };
        saved = { ...saved, items: JSON.parse(params[2]), status: "pending", buyer_note: "", version: saved.version + 1, updated_at: new Date() };
        return { rows: [saved] };
      }
      if (query.includes("SET status=$2")) {
        if (!saved || saved.id !== params[0] || saved.status !== "pending" || saved.version !== params[3]) return { rows: [] };
        saved = { ...saved, status: params[1], buyer_note: params[2], version: saved.version + 1, buyer_responded_at: new Date(), updated_at: new Date() };
        return { rows: [saved] };
      }
      throw new Error(`Unexpected SQL in test: ${query}`);
    },
  };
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

test("saved bundles wait for buyer review and keep the same link after seller revision", async () => {
  const sql = persistentSql(rows);
  const created = await createMarketplaceBundleRequest(sql as never, "seller-1", [
    { listingId: 8, priceCents: 1025 },
    { listingId: 3, priceCents: 1250 },
  ], secret);
  assert.match(created.token, /^bundle-42\.[A-Za-z0-9_-]{43}$/);

  const pending = await verifyMarketplaceBundleLink(sql as never, created.token, secret);
  assert.equal(pending.status, "pending");
  assert.equal(pending.version, 1);

  const changes = await decideMarketplaceBundleRequest(sql as never, created.token, {
    version: 1, action: "request_changes", note: "Please lower the second item.",
  }, secret);
  assert.equal(changes.status, "changes_requested");
  assert.equal(changes.buyerNote, "Please lower the second item.");

  const revised = await updateMarketplaceBundleRequest(sql as never, "seller-1", 42, 2, [
    { listingId: 3, priceCents: 1200 },
    { listingId: 8, priceCents: 1000 },
  ], secret);
  assert.equal(revised.token, created.token);
  assert.equal(revised.status, "pending");
  assert.equal(revised.version, 3);

  const refreshed = await verifyMarketplaceBundleLink(sql as never, created.token, secret);
  assert.equal(refreshed.items[0].priceCents, 1200);
  assert.equal(refreshed.buyerNote, "");

  const approved = await decideMarketplaceBundleRequest(sql as never, created.token, {
    version: 3, action: "approve",
  }, secret);
  assert.equal(approved.status, "approved");
  assert.equal(approved.version, 4);
  await assert.rejects(
    () => decideMarketplaceBundleRequest(sql as never, created.token, { version: 4, action: "request_changes", note: "Too late" }, secret),
    (error: unknown) => error instanceof MarketplaceError && error.status === 409,
  );
});

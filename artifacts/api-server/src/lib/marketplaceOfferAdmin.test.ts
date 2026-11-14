import assert from "node:assert/strict";
import { test } from "node:test";
import { cancelAcceptedMarketplaceOffer } from "./marketplaceOffers";

function fixture({ order = false, version = 4, status = "accepted" }: { order?: boolean; version?: number; status?: string } = {}) {
  const listing = { id: 19, status: "listed", review_status: "approved" };
  const offer = { id: 7, listing_id: 19, buyer_id: "buyer", status, version };
  const calls: string[] = [];
  const sql = {
    async query(query: string) {
      calls.push(query);
      if (query === "SELECT listing_id FROM marketplace_offers WHERE id=$1") return { rows: [{ listing_id: 19 }] };
      if (query.startsWith("SELECT id,status,review_status FROM listings")) return { rows: [listing] };
      if (query === "SELECT * FROM marketplace_offers WHERE id=$1 FOR UPDATE") return { rows: [offer] };
      if (query.includes("FROM marketplace_orders")) return { rows: order ? [{ id: "paid-order" }] : [] };
      if (query.includes("UPDATE marketplace_offers SET status='canceled'")) {
        offer.status = "canceled";
        offer.version++;
        return { rows: [{ id: offer.id }] };
      }
      return { rows: [] };
    },
  };
  return { sql: sql as any, calls, offer, listing };
}

test("owner cancellation closes accepted test offer and preserves the public listing", async () => {
  const f = fixture();
  const result = await cancelAcceptedMarketplaceOffer(f.sql, 7, 4);
  assert.deepEqual(result, { success: true, listingRemainsActive: true });
  assert.equal(f.offer.status, "canceled");
  assert.equal(f.offer.version, 5);
  assert.equal(f.listing.status, "listed");
  assert.ok(f.calls.includes("COMMIT"));
});

test("owner cancellation refuses stale, closed, or ordered offers", async () => {
  await assert.rejects(() => cancelAcceptedMarketplaceOffer(fixture().sql, 7, 3), /changed/);
  await assert.rejects(() => cancelAcceptedMarketplaceOffer(fixture({ status: "declined" }).sql, 7, 4), /Only an accepted offer/);
  await assert.rejects(() => cancelAcceptedMarketplaceOffer(fixture({ order: true }).sql, 7, 4), /has an order/);
});

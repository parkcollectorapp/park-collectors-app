import assert from "node:assert/strict";
import test from "node:test";
import type Stripe from "stripe";
import { addMarketplaceSales, addMembershipInvoice, addUpfrontMembershipPurchases, collectMembershipSales, emptySalesMonths, type ReportOrder } from "./ownerSalesReport";

test("marketplace money uses each event month and never counts held seller funds as earnings", () => {
  const months = emptySalesMonths(2026);
  const base: ReportOrder = { paid_at: "2026-01-31T23:59:00Z", released_at: null, refunded_at: null,
    gross_cents: 7628, platform_fee_cents: 500, processing_fee_cents: 258, fee_cents: 758,
    net_cents: 6870, transfer_id: null, refund_id: null };
  addMarketplaceSales(months, [
    base,
    { ...base, paid_at: "2025-12-31T23:59:59Z", released_at: "2026-02-01T00:00:00Z", transfer_id: "tr_fixture" },
    { ...base, refunded_at: "2026-03-01T00:00:00Z", refund_id: "re_fixture" },
    { ...base, paid_at: null }, // unpaid checkout
  ]);
  assert.equal(months.length, 12);
  assert.equal(months[0].marketplaceOrders, 2);
  assert.equal(months[0].marketplaceGrossCents, 15256);
  assert.equal(months[0].marketplacePlatformEarnedCents, 0);
  assert.equal(months[1].marketplacePlatformEarnedCents, 500);
  assert.equal(months[1].marketplaceProcessingAllowanceCents, 258);
  assert.equal(months[1].marketplaceSellerPaidCents, 6870);
  assert.equal(months[2].marketplaceRefundedCents, 7628);
});

test("seller payout totals use the actual transfer after arrears, including fully offset payouts", () => {
  const months = emptySalesMonths(2026);
  const order = { paid_at: null, released_at: "2026-01-03T00:00:00Z", refunded_at: null,
    gross_cents: 10000, platform_fee_cents: 500, processing_fee_cents: 329, fee_cents: 829,
    net_cents: 9171, transfer_id: "tr_fixture", refund_id: null };
  addMarketplaceSales(months, [{ ...order, payout_net_cents: 8342 },
    { ...order, payout_net_cents: 0, transfer_id: null }]);
  assert.equal(months[0].marketplaceSellerPaidCents, 8342);
  assert.equal(months[0].marketplacePlatformEarnedCents, 1000);
});

function invoice(overrides = {}) {
  return { id: "in_fixture", status: "paid", currency: "usd", amount_paid: 499,
    status_transitions: { paid_at: Date.parse("2026-02-01T00:00:00Z") / 1000 },
    lines: { data: [{ pricing: { price_details: { price: "price_membership" } } }], has_more: false },
    ...overrides } as unknown as Stripe.Invoice;
}
test("membership counts actual paid invoices, not unrelated, zero/free, unpaid, or other years", () => {
  const months = emptySalesMonths(2026);
  for (const row of [invoice(), invoice({ amount_paid: 0 }), invoice({ status: "open" }),
    invoice({ lines: { data: [], has_more: false } }),
    invoice({ status_transitions: { paid_at: Date.parse("2025-12-31T23:59:59Z") / 1000 } }),
    invoice({ parent: { subscription_details: { subscription: "sub_old" } }, lines: { data: [] } })]) {
    addMembershipInvoice(months, row, "price_membership", new Set(["sub_old"]));
  }
  assert.equal(months[1].membershipPayments, 2);
  assert.equal(months[1].membershipCollectedCents, 998);
  assert.equal(months[0].membershipCollectedCents, 0);
  assert.throws(() => addMembershipInvoice(months, invoice({ currency: "eur" }), "price_membership", new Set()), /non-USD/);
});
test("invoice iterator includes later pages and retrieves truncated invoice lines", async () => {
  const months = emptySalesMonths(2026);
  const stripe = { invoices: {
    list: async function* () { yield invoice(); yield invoice({ lines: { has_more: true, data: [] } }); },
    listLineItems: async function* () { yield { pricing: { price_details: { price: "price_membership" } } }; },
  } } as unknown as Stripe;
  await collectMembershipSales(stripe, months, "price_membership", new Set());
  assert.equal(months[1].membershipPayments, 2);
});

test("upfront membership payments count in their payment month", () => {
  const months = emptySalesMonths(2026);
  addUpfrontMembershipPurchases(months, [
    { paid_at: "2026-02-14T15:00:00.000Z", amount_cents: 4999 },
    { paid_at: "2026-02-20T15:00:00.000Z", amount_cents: 12600 },
    { paid_at: "2025-12-31T23:59:00.000Z", amount_cents: 4999 },
  ]);
  assert.equal(months[1].membershipPayments, 2);
  assert.equal(months[1].membershipCollectedCents, 17599);
  assert.equal(months[0].membershipPayments, 0);
});

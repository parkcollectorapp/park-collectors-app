import type Stripe from "stripe";
import type { OwnerSalesMonth } from "@workspace/api-zod";

export function emptySalesMonths(year: number): OwnerSalesMonth[] {
  return Array.from({ length: 12 }, (_, i) => ({
    month: `${year}-${String(i + 1).padStart(2, "0")}`,
    membershipPayments: 0, membershipCollectedCents: 0,
    marketplaceOrders: 0, marketplaceGrossCents: 0, marketplaceRefundedCents: 0,
    marketplacePlatformEarnedCents: 0, marketplaceProcessingAllowanceCents: 0,
    marketplaceSellerPaidCents: 0,
  }));
}

export function salesMonth(months: OwnerSalesMonth[], date: Date | string | null) {
  if (!date) return undefined;
  const value = new Date(date);
  if (!Number.isFinite(value.getTime())) return undefined;
  return months.find(month => month.month === value.toISOString().slice(0, 7));
}

export type ReportOrder = {
  paid_at: Date | string | null; released_at: Date | string | null; refunded_at: Date | string | null;
  gross_cents: number; platform_fee_cents: number | null; processing_fee_cents: number | null;
  fee_cents: number; net_cents: number; transfer_id: string | null; refund_id: string | null;
  payout_net_cents?: number | null;
};

export function addMarketplaceSales(months: OwnerSalesMonth[], orders: ReportOrder[]) {
  for (const order of orders) {
    const paid = salesMonth(months, order.paid_at);
    if (paid) {
      paid.marketplaceOrders++;
      paid.marketplaceGrossCents += order.gross_cents;
    }
    // App refunds are full-order refunds; pending refunds have no refunded_at.
    const refunded = order.refund_id && salesMonth(months, order.refunded_at);
    if (refunded) refunded.marketplaceRefundedCents += order.gross_cents;
    const sellerPaid = order.payout_net_cents ?? order.net_cents;
    const released = (order.transfer_id || sellerPaid === 0) && salesMonth(months, order.released_at);
    if (released) {
      // Historical percentage-fee orders predate the separate processing allowance.
      released.marketplacePlatformEarnedCents += order.platform_fee_cents ?? order.fee_cents;
      released.marketplaceProcessingAllowanceCents += order.processing_fee_cents ?? 0;
      released.marketplaceSellerPaidCents += sellerPaid;
    }
  }
}

export function addUpfrontMembershipPurchases(
  months: OwnerSalesMonth[],
  purchases: { paid_at: Date | string; amount_cents: number }[],
) {
  for (const purchase of purchases) {
    const month = salesMonth(months, purchase.paid_at);
    if (!month) continue;
    month.membershipPayments++;
    month.membershipCollectedCents += purchase.amount_cents;
  }
}

export function addMembershipInvoice(
  months: OwnerSalesMonth[], invoice: Stripe.Invoice, priceId: string, memberSubscriptionIds: Set<string>,
) {
  const legacy = invoice as Stripe.Invoice & { subscription?: string | { id: string } | null };
  const subscription = invoice.parent?.subscription_details?.subscription ?? legacy.subscription;
  const subscriptionId = typeof subscription === "string" ? subscription : subscription?.id;
  const ownerMetadata = invoice.parent?.subscription_details?.metadata?.collectorProfileId;
  const hasMembershipPrice = invoice.lines.data.some(line => {
    const legacyLine = line as typeof line & { price?: { id: string } | null };
    const price = line.pricing?.price_details?.price;
    return (typeof price === "string" ? price : price?.id) === priceId || legacyLine.price?.id === priceId;
  });
  if (!(ownerMetadata || (subscriptionId && memberSubscriptionIds.has(subscriptionId)) || hasMembershipPrice)) return;
  if (invoice.currency !== "usd") throw new Error("A membership invoice uses a non-USD currency. Review it in Stripe.");
  const paidAt = invoice.status_transitions.paid_at;
  if (invoice.status !== "paid" || !paidAt || invoice.amount_paid <= 0) return;
  const month = salesMonth(months, new Date(paidAt * 1000));
  if (month) {
    month.membershipPayments++;
    month.membershipCollectedCents += invoice.amount_paid;
  }
}

/** Read-only, paginated Stripe receipts. No predicted MRR or unpaid invoices. */
export async function collectMembershipSales(
  stripe: Stripe, months: OwnerSalesMonth[], priceId: string, memberSubscriptionIds: Set<string>,
) {
  let count = 0;
  for await (const invoice of stripe.invoices.list({ status: "paid", limit: 100 })) {
    if (++count > 10000) throw new Error("Invoice history exceeds the report limit. Ask the builder to extend reporting.");
    // Never report a partial invoice page as a complete membership match.
    if (invoice.lines.has_more) {
      const lines: Stripe.InvoiceLineItem[] = [];
      for await (const line of stripe.invoices.listLineItems(invoice.id, { limit: 100 })) lines.push(line);
      invoice.lines.data = lines;
    }
    addMembershipInvoice(months, invoice, priceId, memberSubscriptionIds);
  }
}

import { Router } from "express";
import { pool } from "@workspace/db";
import { GetOwnerSalesReportResponse } from "@workspace/api-zod";
import { currentUserId, getAdminEmail } from "../lib/collectorAccess";
import { getStripeClient } from "../stripeClient";
import { addMarketplaceSales, addUpfrontMembershipPurchases, collectMembershipSales, emptySalesMonths, type ReportOrder } from "../lib/ownerSalesReport";

const router = Router();
router.get("/collectors/admin/sales-report", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!await getAdminEmail(req)) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." });
    return;
  }
  const year = Number(req.query.year);
  if (!/^\d{4}$/.test(String(req.query.year)) || !Number.isInteger(year) || year < 2020 || year > 2100) {
    res.status(400).json({ error: "Choose a report year between 2020 and 2100." }); return;
  }
  const months = emptySalesMonths(year);
  const start = `${year}-01-01T00:00:00Z`, end = `${year + 1}-01-01T00:00:00Z`;
  const { rows } = await pool.query<ReportOrder>(`
    SELECT paid_at,released_at,refunded_at,gross_cents,platform_fee_cents,processing_fee_cents,
      fee_cents,net_cents,payout_net_cents,transfer_id,refund_id FROM marketplace_orders
    WHERE (paid_at >= $1 AND paid_at < $2) OR (released_at >= $1 AND released_at < $2)
       OR (refunded_at >= $1 AND refunded_at < $2)`, [start, end]);
  addMarketplaceSales(months, rows);
  let membershipAvailable = false;
  let membershipError: string | null = "Historical membership receipt reporting is not configured.";
  let stripeMode: "live" | "test" | "unavailable" = "unavailable";
  if (process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID) {
    try {
      const stripe = getStripeClient();
      const price = await stripe.prices.retrieve(process.env.STRIPE_PRICE_ID);
      stripeMode = price.livemode ? "live" : "test";
      // Historical subscriptions remain attributable after a configured price change.
      const subscriptions = await pool.query<{ id: string }>(`
        SELECT id FROM stripe.subscriptions
        WHERE metadata->>'collectorProfileId' IS NOT NULL`);
      await collectMembershipSales(stripe, months, process.env.STRIPE_PRICE_ID, new Set(subscriptions.rows.map(row => row.id)));
      membershipAvailable = true;
      membershipError = null;
    } catch (error) {
      // A partial scan must never appear as an accurate zero or partial total.
      for (const month of months) { month.membershipPayments = 0; month.membershipCollectedCents = 0; }
      req.log?.error({ err: error }, "Owner membership sales report unavailable");
      membershipError = "Historical membership receipts could not be loaded from Stripe. Retry or check Stripe permissions; marketplace figures remain available.";
    }
  }
  const { rows: upfrontMemberships } = await pool.query<{ paid_at: Date | string; amount_cents: number }>(`
    SELECT paid_at,amount_cents FROM membership_access_purchases
    WHERE paid_at >= $1 AND paid_at < $2`, [start, end]);
  addUpfrontMembershipPurchases(months, upfrontMemberships);
  res.json(GetOwnerSalesReportResponse.parse({
    year, currency: "USD", timezone: "UTC", generatedAt: new Date().toISOString(),
    membershipAvailable, membershipError, stripeMode, months,
  }));
});
export default router;

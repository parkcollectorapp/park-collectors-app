import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import type { PoolClient } from "@workspace/db";
import { MarketplaceError } from "./marketplacePolicy";
import { enqueueMarketplaceEmails } from "./marketplaceEmails";

type Sql = Pick<PoolClient, "query">;
type OrderRow = {
  id: string;
  buyer_id: string | null;
  seller_id: string;
  seller_account_id: string;
  bucket_name: string;
  state: string;
  paid_at: Date | null;
  shipped_at: Date | null;
  delivered_at: Date | null;
  released_at: Date | null;
  transfer_id: string | null;
  refund_id: string | null;
  charge_id: string | null;
  gross_cents: number;
  carrier: string | null;
  tracking_number: string | null;
  label_state: string | null;
  label_purchased_at: Date | null;
  payout_net_cents: number | null;
  delivery_issue_open: boolean;
  payout_allocations_exist: boolean;
};

function assertReassignable(order: OrderRow) {
  if (order.state !== "paid" || !order.paid_at || order.shipped_at || order.delivered_at ||
      order.released_at || order.transfer_id || order.refund_id || order.payout_net_cents != null ||
      order.carrier || order.tracking_number || order.label_state === "purchased" ||
      order.label_purchased_at || order.delivery_issue_open || order.payout_allocations_exist) {
    throw new MarketplaceError("Only paid orders that have not shipped, bought a label, opened a delivery issue, or started payout can be reassigned.", 409);
  }
}

async function orderForReassignment(sql: Sql, id: string, lock = false) {
  const { rows: [order] } = await sql.query<OrderRow>(`
    SELECT o.id,o.buyer_id,o.seller_id,o.seller_account_id,o.bucket_name,o.state,o.paid_at,
      o.shipped_at,o.delivered_at,o.released_at,o.transfer_id,o.refund_id,o.charge_id,o.gross_cents,
      o.carrier,o.tracking_number,o.label_state,o.label_purchased_at,o.payout_net_cents,
      EXISTS(SELECT 1 FROM order_delivery_issues i WHERE i.order_id=o.id AND i.resolved_at IS NULL) AS delivery_issue_open,
      EXISTS(SELECT 1 FROM cancellation_fee_allocations a WHERE a.payout_order_id=o.id AND a.voided_at IS NULL) AS payout_allocations_exist
    FROM marketplace_orders o WHERE o.id=$1 ${lock ? "FOR UPDATE" : ""}`, [id]);
  if (!order) throw new MarketplaceError("Order not found.", 404);
  assertReassignable(order);
  return order;
}

export async function orderReassignmentOptions(sql: Sql, id: string) {
  const order = await orderForReassignment(sql, id);
  const [{ rows: [current] }, { rows: candidates }] = await Promise.all([
    sql.query<{ name: string }>("SELECT name FROM collector_profiles WHERE id=$1", [order.seller_id]),
    sql.query<{ id: string; name: string }>(`
      SELECT p.id,p.name FROM collector_profiles p
      JOIN seller_payout_accounts a ON a.member_id=p.id
      LEFT JOIN member_account_controls c ON c.member_id=p.id
      WHERE p.group_confirmed=true AND p.id<>$1 AND ($2::text IS NULL OR p.id<>$2)
        AND c.suspended_at IS NULL
      ORDER BY lower(p.name),p.id`, [order.seller_id, order.buyer_id]),
  ]);
  return {
    orderId: id,
    currentSellerId: order.seller_id,
    currentSellerName: current?.name ?? "Current seller",
    candidates,
  };
}

export async function reassignMarketplaceOrder(
  sql: Sql,
  stripe: Stripe,
  orderId: string,
  ownerId: string,
  expectedSellerId: string,
  nextSellerId: string,
) {
  if (nextSellerId === expectedSellerId) throw new MarketplaceError("Choose a different seller.", 400);
  await sql.query("SELECT pg_advisory_lock(hashtextextended($1,0))", [`market-order:${orderId}`]);
  try {
    const initial = await orderForReassignment(sql, orderId);
    if (initial.seller_id !== expectedSellerId) throw new MarketplaceError("The order assignment changed. Refresh and try again.", 409);
    if (initial.buyer_id === nextSellerId) throw new MarketplaceError("The buyer cannot be assigned as the seller.", 400);
    if (!initial.charge_id) throw new MarketplaceError("Verified payment is required before changing the seller.", 409);

    const { rows: [recipient] } = await sql.query<{
      id: string; name: string; stripe_account_id: string; suspended_at: Date | null;
    }>(`SELECT p.id,p.name,a.stripe_account_id,c.suspended_at
      FROM collector_profiles p JOIN seller_payout_accounts a ON a.member_id=p.id
      LEFT JOIN member_account_controls c ON c.member_id=p.id
      WHERE p.id=$1 AND p.group_confirmed=true`, [nextSellerId]);
    if (!recipient) throw new MarketplaceError("Choose a member with a connected marketplace payout account.", 409);
    if (recipient.suspended_at) throw new MarketplaceError("A suspended account cannot be assigned an order.", 409);

    const [charge, transfers, account] = await Promise.all([
      stripe.charges.retrieve(initial.charge_id),
      stripe.transfers.list({ transfer_group: orderId, limit: 100 }),
      stripe.v2.core.accounts.retrieve(recipient.stripe_account_id, {
        include: ["configuration.recipient", "requirements"],
      }),
    ]);
    if (!charge.paid || charge.refunded || charge.disputed || charge.amount_refunded > 0 ||
        charge.amount !== initial.gross_cents) {
      throw new MarketplaceError("Payment is refunded, disputed, or cannot be verified; the seller cannot be changed.", 409);
    }
    if (transfers.data.length) throw new MarketplaceError("A Stripe transfer already exists for this order; owner review is required.", 409);
    const stripeBalance = account.configuration?.recipient?.capabilities?.stripe_balance;
    const ready = !account.closed && stripeBalance?.stripe_transfers?.status === "active" &&
      stripeBalance?.payouts?.status === "active";
    if (!ready) throw new MarketplaceError("The selected seller’s Stripe account is not ready for transfers and payouts.", 409);
    const accountOwner = (account as typeof account & { metadata?: Record<string, string> }).metadata?.collectorProfileId;
    if (accountOwner && accountOwner !== nextSellerId) throw new MarketplaceError("The connected Stripe account does not belong to this member.", 409);

    await sql.query("BEGIN");
    try {
      const order = await orderForReassignment(sql, orderId, true);
      if (order.seller_id !== expectedSellerId) throw new MarketplaceError("The order assignment changed. Refresh and try again.", 409);
      if (order.charge_id !== initial.charge_id || order.seller_account_id !== initial.seller_account_id)
        throw new MarketplaceError("The order payment or payout destination changed. Refresh and try again.", 409);
      const { rows: [currentAccount] } = await sql.query<{ stripe_account_id: string }>(
        "SELECT stripe_account_id FROM seller_payout_accounts WHERE member_id=$1 FOR SHARE", [nextSellerId]);
      const { rows: [currentRecipient] } = await sql.query<{ suspended_at: Date | null }>(
        "SELECT suspended_at FROM member_account_controls WHERE member_id=$1", [nextSellerId]);
      if (currentAccount?.stripe_account_id !== recipient.stripe_account_id || currentRecipient?.suspended_at)
        throw new MarketplaceError("The selected seller’s account changed or is suspended. Refresh and try again.", 409);
      const { rows: [updated] } = await sql.query<{ id: string }>(`
        UPDATE marketplace_orders SET seller_id=$2,seller_account_id=$3
        WHERE id=$1 AND seller_id=$4 AND state='paid' AND transfer_id IS NULL AND refund_id IS NULL
        RETURNING id`, [orderId, nextSellerId, recipient.stripe_account_id, expectedSellerId]);
      if (!updated) throw new MarketplaceError("The order is no longer eligible for reassignment.", 409);

      const auditId = randomUUID();
      await sql.query(`INSERT INTO marketplace_order_reassignments
        (id,order_id,previous_seller_id,new_seller_id,previous_stripe_account_id,new_stripe_account_id,changed_by)
        VALUES($1,$2,$3,$4,$5,$6,$7)`,
      [auditId, orderId, expectedSellerId, nextSellerId, initial.seller_account_id, recipient.stripe_account_id, ownerId]);
      const recipients: Array<{ memberId: string; kind: string }> = [
        { memberId: expectedSellerId, kind: "order_assignment_removed" },
        { memberId: nextSellerId, kind: "order_assignment" },
        ...(order.buyer_id ? [{ memberId: order.buyer_id, kind: "order_assignment_buyer" }] : []),
      ];
      for (const { memberId, kind } of recipients) {
        await sql.query(`INSERT INTO member_notification_events(id,member_id,kind,source_id,email_status)
          VALUES($1,$2,$3,$4,'skipped') ON CONFLICT(id) DO NOTHING`,
        [`order-assignment:${auditId}:${kind}:${memberId}`, memberId, kind, orderId]);
      }
      await enqueueMarketplaceEmails(sql, orderId, "reassigned", auditId);
      await sql.query("COMMIT");
      return { orderId, previousSellerId: expectedSellerId, newSellerId: nextSellerId, newSellerName: recipient.name };
    } catch (error) {
      await sql.query("ROLLBACK");
      throw error;
    }
  } finally {
    await sql.query("SELECT pg_advisory_unlock(hashtextextended($1,0))", [`market-order:${orderId}`]);
  }
}

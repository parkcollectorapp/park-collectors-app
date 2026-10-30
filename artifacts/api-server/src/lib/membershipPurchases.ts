import type Stripe from "stripe";
import { pool } from "@workspace/db";
import { getStripeClient } from "../stripeClient";
import { addCalendarMonths, MEMBERSHIP_PLAN_DETAILS, membershipPriceId, parseMembershipPlan, validMembershipPrice } from "./membershipPlans";

const purchaseEvents = new Set(["checkout.session.completed", "checkout.session.async_payment_succeeded"]);

/**
 * Re-fetches and verifies a completed one-time Checkout Session before granting
 * a fixed access term. Safe to call from both the signed webhook and success
 * return because the session ID is the ledger's primary key.
 */
export async function recordPaidMembershipCheckout(sessionId: string, expectedMemberId?: string) {
  const stripe = getStripeClient();
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const plan = parseMembershipPlan(session.metadata?.membershipPlan);
  if (!plan || plan === "monthly" || session.mode !== "payment" || session.status !== "complete" || session.payment_status !== "paid") {
    throw new Error("Membership payment is not complete.");
  }
  const memberId = session.client_reference_id;
  if (!memberId || (expectedMemberId && memberId !== expectedMemberId) ||
      session.metadata?.collectorProfileId !== memberId) {
    throw new Error("Membership payment does not match the signed-in member.");
  }
  const { rows: [profile] } = await pool.query(
    "SELECT stripe_customer_id FROM collector_profiles WHERE id=$1", [memberId],
  );
  const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id;
  if (!profile || !customerId || profile.stripe_customer_id !== customerId) {
    throw new Error("Membership payment customer does not match the member.");
  }
  const priceId = membershipPriceId(plan);
  if (!priceId) throw new Error("This upfront membership plan is not configured.");
  const [lineItems, price] = await Promise.all([
    stripe.checkout.sessions.listLineItems(sessionId, { limit: 2 }),
    stripe.prices.retrieve(priceId),
  ]);
  if (!validMembershipPrice(plan, price) || lineItems.data.length !== 1 ||
      lineItems.data[0].quantity !== 1 || lineItems.data[0].price?.id !== priceId ||
      session.amount_total !== MEMBERSHIP_PLAN_DETAILS[plan].amountCents) {
    throw new Error("Membership Checkout does not match the configured plan.");
  }
  const paymentIntentId = typeof session.payment_intent === "string"
    ? session.payment_intent : session.payment_intent?.id;
  if (!paymentIntentId) throw new Error("The membership payment is not attached to a PaymentIntent.");
  const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId);
  if (paymentIntent.status !== "succeeded" || paymentIntent.amount_received !== MEMBERSHIP_PLAN_DETAILS[plan].amountCents ||
      paymentIntent.currency !== "usd") {
    throw new Error("Stripe has not confirmed the full membership payment.");
  }
  const paidAt = new Date(paymentIntent.created * 1000);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", [`membership-access:${memberId}`]);
    const { rows: [existing] } = await client.query(
      "SELECT checkout_session_id FROM membership_access_purchases WHERE checkout_session_id=$1", [sessionId],
    );
    if (existing) {
      await client.query("COMMIT");
      return;
    }
    const { rows: [latest] } = await client.query(
      "SELECT max(access_until) AS access_until FROM membership_access_purchases WHERE member_id=$1", [memberId],
    );
    const now = new Date();
    const priorUntil = latest?.access_until ? new Date(latest.access_until) : null;
    const startsAt = priorUntil && priorUntil > now ? priorUntil : now;
    const accessUntil = addCalendarMonths(startsAt, MEMBERSHIP_PLAN_DETAILS[plan].months);
    await client.query(
      `INSERT INTO membership_access_purchases
        (checkout_session_id,member_id,plan,stripe_price_id,amount_cents,paid_at,access_starts_at,access_until)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (checkout_session_id) DO NOTHING`,
      [sessionId, memberId, plan, priceId, MEMBERSHIP_PLAN_DETAILS[plan].amountCents, paidAt, startsAt, accessUntil],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function processMembershipPaymentEvent(event: Stripe.Event) {
  if (!purchaseEvents.has(event.type)) return;
  const session = event.data.object as Stripe.Checkout.Session;
  if (session.mode !== "payment" || !session.metadata?.membershipPlan || session.metadata.membershipPlan === "monthly") return;
  await recordPaidMembershipCheckout(session.id);
}

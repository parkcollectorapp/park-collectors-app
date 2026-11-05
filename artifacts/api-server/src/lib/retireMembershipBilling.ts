import type Stripe from "stripe";

/** Retire only this app's membership billing; never marketplace payments.
 * Metadata is written by our former membership checkout implementation.
 * Legacy subscriptions can also be identified by the configured membership price.
 */
export async function retireMembershipBilling(stripe: Stripe) {
  const prices = new Set([
    process.env.STRIPE_PRICE_ID,
    process.env.STRIPE_ANNUAL_PRICE_ID,
    process.env.STRIPE_THREE_YEAR_PRICE_ID,
  ].filter(Boolean));
  let canceled = 0;
  let expired = 0;
  for await (const sub of stripe.subscriptions.list({ status: "all", limit: 100 })) {
    if (["canceled", "incomplete_expired"].includes(sub.status)) continue;
    if (!sub.metadata?.collectorProfileId &&
        !sub.items.data.some(item => prices.has(item.price.id))) continue;
    await stripe.subscriptions.cancel(sub.id, { invoice_now: false, prorate: false });
    canceled++;
  }
  for await (const session of stripe.checkout.sessions.list({ status: "open", limit: 100 })) {
    if (!session.metadata?.collectorProfileId || !session.metadata?.membershipPlan) continue;
    await stripe.checkout.sessions.expire(session.id);
    expired++;
  }
  return { canceled, expired };
}

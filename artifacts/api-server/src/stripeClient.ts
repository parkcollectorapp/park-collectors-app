import Stripe from "stripe";
import { StripeSync, runMigrations } from "stripe-replit-sync";
import { logger } from "./lib/logger";
import { membershipPriceId, validMembershipPrice, type MembershipPlan } from "./lib/membershipPlans";

let sync: StripeSync | null = null;
let initialized = false;
const validPlans: Record<MembershipPlan, boolean> = { monthly: false, annual: false, three_year: false };
export function stripeConfigured() {
  return ["STRIPE_SECRET_KEY","STRIPE_PUBLISHABLE_KEY","STRIPE_WEBHOOK_SECRET","STRIPE_PRICE_ID"]
    .every(key => !!process.env[key]?.trim());
}
export function stripeReady() { return stripeConfigured() && initialized; }
export function membershipPlanReady(plan: MembershipPlan) { return stripeReady() && validPlans[plan]; }
export function membershipPlansReady() {
  return {
    monthly: membershipPlanReady("monthly"),
    annual: membershipPlanReady("annual"),
    threeYear: membershipPlanReady("three_year"),
  };
}
export function getStripeClient() {
  if (!process.env.STRIPE_SECRET_KEY) throw new Error("Stripe is not configured.");
  return new Stripe(process.env.STRIPE_SECRET_KEY, { maxNetworkRetries: 2, timeout: 15000 });
}
export function getStripeSync() {
  if (!sync) throw new Error("Stripe sync is not initialized.");
  return sync;
}
export async function initializeStripe() {
  if (!stripeConfigured()) {
    logger.info("Stripe secrets incomplete; subscriptions opening shortly. Unexpired free-year access remains available.");
    return;
  }
  try {
    await runMigrations({ databaseUrl: process.env.DATABASE_URL! });
    sync = new StripeSync({
      stripeSecretKey: process.env.STRIPE_SECRET_KEY!,
      stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET!,
      poolConfig: { connectionString: process.env.DATABASE_URL! },
      revalidateObjectsViaStripeApi: ["subscription"],
    });
    // The owner supplies the webhook secret, so register the endpoint in Stripe
    // instead of replacing it with a managed endpoint with a different secret.
    await sync.syncBackfill({ object: "all" });
    const stripe = getStripeClient();
    const monthly = await stripe.prices.retrieve(process.env.STRIPE_PRICE_ID!);
    if (!validMembershipPrice("monthly", monthly)) {
      throw new Error("STRIPE_PRICE_ID must be an active USD $4.99/month recurring price.");
    }
    validPlans.monthly = true;
    for (const plan of ["annual", "three_year"] as const) {
      const priceId = membershipPriceId(plan);
      if (!priceId) continue;
      try {
        const price = await stripe.prices.retrieve(priceId);
        if (!validMembershipPrice(plan, price)) {
          logger.warn({ plan }, "Upfront membership price is not the expected active USD one-time price");
          continue;
        }
        validPlans[plan] = true;
      } catch (error) {
        logger.warn({ err: error, plan }, "Upfront membership price is unavailable");
      }
    }
    initialized = true;
    logger.info({ annualPlanReady: validPlans.annual, threeYearPlanReady: validPlans.three_year }, "Stripe membership checkout and webhook synchronization ready");
  } catch (error) {
    // Never take members in their free year offline because payments are unavailable.
    logger.error({ err: error }, "Stripe unavailable; subscriptions opening shortly");
  }
}

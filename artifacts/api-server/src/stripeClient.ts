import Stripe from "stripe";
import { StripeSync, runMigrations } from "stripe-replit-sync";
import { logger } from "./lib/logger";
import type { MembershipPlan } from "./lib/membershipPlans";
import { retireMembershipBilling } from "./lib/retireMembershipBilling";

let sync: StripeSync | null = null;
let initialized = false;
const validPlans: Record<MembershipPlan, boolean> = { monthly: false, annual: false, three_year: false };
export function stripeConfigured() {
  return ["STRIPE_SECRET_KEY","STRIPE_PUBLISHABLE_KEY","STRIPE_WEBHOOK_SECRET"]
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
    logger.info("Stripe secrets incomplete; marketplace payments unavailable. Membership remains free.");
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
    initialized = true;
    logger.info("Stripe marketplace payments and webhook synchronization ready");
    try {
      const result = await retireMembershipBilling(getStripeClient());
      logger.info(result, "Retired membership subscriptions and open membership checkouts; membership is free");
    } catch (error) {
      // A billing-retirement error must not disable physical-goods checkout.
      logger.error({ err: error }, "Could not retire old membership billing; owner review required");
    }
  } catch (error) {
    // Never take members in their free year offline because payments are unavailable.
    logger.error({ err: error }, "Stripe unavailable; subscriptions opening shortly");
  }
}

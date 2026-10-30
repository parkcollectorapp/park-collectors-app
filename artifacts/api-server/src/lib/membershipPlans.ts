import type Stripe from "stripe";

export type MembershipPlan = "monthly" | "annual" | "three_year";

export const MEMBERSHIP_PLAN_DETAILS = {
  monthly: { amountCents: 499, months: 0, priceIdEnv: "STRIPE_PRICE_ID" },
  annual: { amountCents: 4999, months: 12, priceIdEnv: "STRIPE_ANNUAL_PRICE_ID" },
  three_year: { amountCents: 12600, months: 36, priceIdEnv: "STRIPE_THREE_YEAR_PRICE_ID" },
} as const;

export function parseMembershipPlan(value: unknown): MembershipPlan | null {
  return value === "monthly" || value === "annual" || value === "three_year" ? value : null;
}

export function membershipPriceId(plan: MembershipPlan): string | undefined {
  return process.env[MEMBERSHIP_PLAN_DETAILS[plan].priceIdEnv]?.trim() || undefined;
}

export function validMembershipPrice(plan: MembershipPlan, price: Stripe.Price): boolean {
  const details = MEMBERSHIP_PLAN_DETAILS[plan];
  if (!price.active || price.currency !== "usd" || price.unit_amount !== details.amountCents) return false;
  if (plan === "monthly") {
    return price.recurring?.interval === "month" && price.recurring.interval_count === 1;
  }
  return price.type === "one_time" && !price.recurring;
}

/** Add calendar months without overflowing short months (e.g. Jan 31 -> Jan 31 next year). */
export function addCalendarMonths(date: Date, months: number): Date {
  const result = new Date(date);
  const originalDay = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(originalDay, lastDay));
  return result;
}

export const MEMBERSHIP_CHECKOUT_POLICY = "monthly-trial-upfront-v1";
export const MONTHLY_TRIAL_DAYS = 10;

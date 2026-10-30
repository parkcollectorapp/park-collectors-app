export const FREE_YEAR_LIMIT = 50;
export type MembershipState = "free_year" | "active" | "pending_subscription" | "paused";

export function isFreeYearNumber(memberNumber: number): boolean {
  return Number.isInteger(memberNumber) && memberNumber >= 1 && memberNumber <= FREE_YEAR_LIMIT;
}

// Stripe's trialing status is available only to a subscription created with a
// payment method on file; incomplete Checkout still grants no access.
export function membershipState(freeAccessUntil: Date | string | null, status?: string | null, now = new Date(), lifetimeFree = false): MembershipState {
  if (lifetimeFree) return "active";
  if (freeAccessUntil && new Date(freeAccessUntil).getTime() > now.getTime()) return "free_year";
  if (status === "active" || status === "trialing") return "active";
  return status ? "paused" : "pending_subscription";
}

export function freeYearSpotsLeft(lastMemberNumber: number): number {
  return Math.max(0, FREE_YEAR_LIMIT - lastMemberNumber);
}

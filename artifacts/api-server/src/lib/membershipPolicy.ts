export const FOUNDING_LIMIT = 50;
export type MembershipState = "founding" | "active" | "pending_subscription" | "paused";

export function isFoundingNumber(memberNumber: number): boolean {
  return Number.isInteger(memberNumber) && memberNumber >= 1 && memberNumber <= FOUNDING_LIMIT;
}

// No trial or incomplete payment grants membership. Cancel-at-period-end remains
// active until Stripe actually ends the paid subscription.
export function membershipState(founding: boolean, status?: string | null): MembershipState {
  if (founding) return "founding";
  if (status === "active") return "active";
  return status ? "paused" : "pending_subscription";
}

export function foundingSpotsLeft(lastMemberNumber: number): number {
  return Math.max(0, FOUNDING_LIMIT - lastMemberNumber);
}

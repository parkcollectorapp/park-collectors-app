import type { Request, Response, NextFunction } from "express";
import { collectorProfilesTable, db, pool } from "@workspace/db";
import { eq } from "drizzle-orm";
import { currentUserId, isAdminEmail } from "./collectorAccess";
import { membershipState } from "./membershipPolicy";
import { stripeReady } from "../stripeClient";
import { hasLifetimeMembership } from "./lifetimeMembership";

export async function getMembership(id: string) {
  const [profile] = await db.select().from(collectorProfilesTable).where(eq(collectorProfilesTable.id,id));
  if (!profile) return null;
  let status: string | null = null;
  let hasSubscription = false;
  let paidAccessUntil: Date | null = null;
  let paidPlan: string | null = null;
  const owner = isAdminEmail(profile.email);
  const lifetimeFree = hasLifetimeMembership(profile.email);
  const inFreeYear = membershipState(profile.freeAccessUntil) === "free_year";
  const { rows: [purchase] } = await pool.query(
    `SELECT plan, max(access_until) AS access_until FROM membership_access_purchases
     WHERE member_id=$1 GROUP BY plan ORDER BY max(access_until) DESC LIMIT 1`,
    [profile.id],
  );
  if (purchase?.access_until && new Date(purchase.access_until) > new Date()) {
    paidAccessUntil = new Date(purchase.access_until);
    paidPlan = purchase.plan as string;
  }
  if (!inFreeYear && !owner && !lifetimeFree && stripeReady() && profile.stripeCustomerId) {
    // Stripe data belongs in the sync-managed stripe schema, not duplicate tables.
    const { rows: [subscription] } = await pool.query(`SELECT status FROM stripe.subscriptions s
      WHERE customer=$1 AND EXISTS (
        SELECT 1 FROM jsonb_array_elements(s.items->'data') item
        WHERE item->'price'->>'id'=$2)
      ORDER BY CASE WHEN status IN ('active','trialing') THEN 0 ELSE 1 END,created DESC LIMIT 1`,
    [profile.stripeCustomerId,process.env.STRIPE_PRICE_ID!]);
    status = subscription?.status ?? null;
    hasSubscription = !!subscription && !["canceled","incomplete_expired"].includes(subscription.status);
  }
  const state = paidAccessUntil ? "active" : membershipState(profile.freeAccessUntil, status, new Date(), lifetimeFree);
  return {
    freeAccessUntil: lifetimeFree ? null : profile.freeAccessUntil?.toISOString() ?? null, memberNumber: profile.memberNumber,
    lifetimeFree,
    paidAccessUntil: paidAccessUntil?.toISOString() ?? null, paidPlan,
    state, hasAccess: owner || state === "free_year" || state === "active",
    hasSubscription, checkoutAvailable: stripeReady(),
  };
}

// A server-side guard covers catalog, photos, contributions and marketplace,
// including URLs entered directly, not just the frontend navigation.
export async function membershipAccess(req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return;
  if ((!req.path.startsWith("/collectors") && !req.path.startsWith("/storage/")) ||
      req.path === "/collectors/me" || req.path === "/collectors/welcome" ||
      req.path === "/collectors/referrals" || req.path === "/collectors/notifications" ||
      req.path.startsWith("/collectors/notifications/") ||
      req.path === "/collectors/terms" || req.path === "/collectors/terms/arbitration-opt-out" ||
      req.path === "/collectors/welcome/dismiss") return next();
  res.setHeader("Cache-Control","private, no-store");
  const id = currentUserId(req);
  if (!id) { res.status(401).json({error:"Sign in is required."}); return; }
  const [profile] = await db.select().from(collectorProfilesTable).where(eq(collectorProfilesTable.id,id));
  if (!profile?.groupConfirmed) {
    res.status(403).json({error:"Complete your collector profile first."}); return;
  }
  const membership = await getMembership(id);
  if (!membership?.hasAccess) {
    res.status(402).json({error:"Membership subscription required.",code:"MEMBERSHIP_REQUIRED",membership}); return;
  }
  next();
}

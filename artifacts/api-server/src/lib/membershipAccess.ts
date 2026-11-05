import type { Request, Response, NextFunction } from "express";
import { collectorProfilesTable, db } from "@workspace/db";
import { eq } from "drizzle-orm";
import { currentUserId } from "./collectorAccess";

export async function getMembership(id: string) {
  const [profile] = await db.select().from(collectorProfilesTable).where(eq(collectorProfilesTable.id,id));
  if (!profile) return null;
  // Membership is free for everyone. Historical billing/enrollment records are
  // retained, but cannot restrict access or depend on Stripe availability.
  return {
    freeAccessUntil: null, memberNumber: profile.memberNumber,
    lifetimeFree: true,
    paidAccessUntil: null, paidPlan: null,
    state: "active" as const, hasAccess: true,
    hasSubscription: false, checkoutAvailable: false,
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
    res.status(403).json({error:"Complete your collector profile first."}); return;
  }
  next();
}

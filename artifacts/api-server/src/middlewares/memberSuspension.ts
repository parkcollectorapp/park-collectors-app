import type { Request, Response, NextFunction } from "express";
import { pool } from "@workspace/db";
import { currentUserId } from "../lib/collectorAccess";

export async function memberSuspension(req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return;
  if (
    req.path === "/storage/public-objects/sponsor-videos/here-we-go-vacations-disney-world-720p.mp4" ||
    req.path === "/storage/public-objects/sponsor-videos/here-we-go-vacations-background.mp4"
  ) {
    return next();
  }
  // Leave public policies, account-deletion requests, carrier/Stripe webhooks and
  // unauthenticated sign-in accessible. Existing financial records are untouched.
  if (!["/collectors", "/storage", "/marketplace"].some(
    prefix => req.path === prefix || req.path.startsWith(`${prefix}/`))) return next();
  const id = currentUserId(req);
  if (!id) return next();
  const { rows } = await pool.query(
    "SELECT suspended_at FROM member_account_controls WHERE member_id=$1 AND suspended_at IS NOT NULL", [id]);
  if (rows.length) {
    res.setHeader("Cache-Control", "private, no-store");
    res.status(403).json({ code: "ACCOUNT_SUSPENDED", error: "Your account is suspended. Contact the app owner for help. Your collection and order history have not been deleted." });
    return;
  }
  next();
}

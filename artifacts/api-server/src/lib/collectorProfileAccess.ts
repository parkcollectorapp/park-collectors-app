import type { Request, Response, NextFunction } from "express";
import { collectorProfilesTable, db } from "@workspace/db";
import { eq } from "drizzle-orm";
import { currentUserId } from "./collectorAccess";

export async function hasCompletedCollectorProfile(id: string) {
  const [profile] = await db.select({ groupConfirmed: collectorProfilesTable.groupConfirmed })
    .from(collectorProfilesTable)
    .where(eq(collectorProfilesTable.id, id));
  return Boolean(profile?.groupConfirmed);
}

/** Protect member data until sign-in and collector-profile setup are complete. */
export async function collectorProfileAccess(req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return;
  if (
    req.path === "/storage/public-objects/sponsor-videos/here-we-go-vacations-disney-world-720p.mp4" ||
    req.path === "/storage/public-objects/sponsor-videos/here-we-go-vacations-background.mp4"
  ) {
    return next();
  }
  if ((!req.path.startsWith("/collectors") && !req.path.startsWith("/storage/")) ||
      req.path === "/collectors/me" || req.path === "/collectors/welcome" ||
      req.path === "/collectors/notifications" ||
      req.path.startsWith("/collectors/notifications/") ||
       (req.path === "/collectors/sponsor-banner" && req.method === "GET") ||
      req.path === "/collectors/terms" || req.path === "/collectors/terms/arbitration-opt-out" ||
      req.path === "/collectors/welcome/dismiss") return next();
  res.setHeader("Cache-Control", "private, no-store");
  const id = currentUserId(req);
  if (!id) {
    res.status(401).json({ error: "Sign in is required." });
    return;
  }
  if (!await hasCompletedCollectorProfile(id)) {
    res.status(403).json({ error: "Complete your collector profile first." });
    return;
  }
  next();
}

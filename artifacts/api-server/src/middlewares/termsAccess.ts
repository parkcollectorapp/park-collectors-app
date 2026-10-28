import type { Request, Response, NextFunction } from "express";
import { currentUserId } from "../lib/collectorAccess";
import { hasAcceptedCurrentTerms } from "../lib/memberTerms";

export async function termsAccess(req: Request, res: Response, next: NextFunction) {
  if (res.headersSent) return;
  const protectedArea = ["/collectors", "/storage", "/marketplace", "/membership"].some(
    prefix => req.path === prefix || req.path.startsWith(`${prefix}/`));
  const allowed = req.path === "/collectors/me" || req.path === "/collectors/terms" ||
    req.path === "/collectors/terms/arbitration-opt-out" ||
    req.path === "/membership/status" || req.path === "/membership/me";
  if (!protectedArea || allowed) return next();
  const id = currentUserId(req);
  // Original route/membership middleware still handles unauthenticated requests.
  if (!id) return next();
  if (!(await hasAcceptedCurrentTerms(id))) {
    res.setHeader("Cache-Control", "private, no-store");
    res.status(403).json({ error: "Please review and sign the membership terms to continue.", code: "TERMS_ACCEPTANCE_REQUIRED" });
    return;
  }
  next();
}

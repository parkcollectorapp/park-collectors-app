import { Router, type Request } from "express";
import { CreateReviewerSessionBody, CreateReviewerSessionResponse } from "@workspace/api-zod";
import { currentUserId } from "../lib/collectorAccess";
import { issueReviewerTicket, ReviewerAccessError } from "../lib/reviewerAccess";

const router = Router();

function isSameOrigin(req: Request) {
  const fetchSite = req.get("sec-fetch-site");
  if (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none") return false;
  // Browser sign-ins must be same-origin. Non-browser clients remain subject to
  // the same credential verification, account allowlist, and persistent limits.
  const origin = req.get("origin");
  if (!origin) return true;
  const host = req.get("x-forwarded-host")?.split(",")[0].trim() ?? req.get("host");
  try { return new URL(origin).host === host; } catch { return false; }
}

router.post("/review-access/session", async (req, res): Promise<void> => {
  if (res.headersSent) return;
  res.setHeader("Cache-Control", "private, no-store");
  res.setHeader("Pragma", "no-cache");
  res.setHeader("Referrer-Policy", "no-referrer");
  if (!isSameOrigin(req)) {
    res.status(403).json({ error: "Open reviewer sign-in on the app website." }); return;
  }
  if (!req.is("application/json")) {
    res.status(400).json({ error: "A JSON sign-in request is required." }); return;
  }
  if (currentUserId(req)) {
    res.status(409).json({ error: "Sign out of your current account before using reviewer sign-in." }); return;
  }
  const parsed = CreateReviewerSessionBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a valid reviewer email and a review password of 20–128 characters." }); return;
  }
  try {
    // req.ip is not derived from an untrusted caller-supplied forwarding header.
    // Behind a shared proxy the network limit is conservatively shared.
    const ticket = await issueReviewerTicket(parsed.data, req.ip ?? req.socket.remoteAddress ?? "unknown");
    res.json(CreateReviewerSessionResponse.parse(ticket));
  } catch (error) {
    if (error instanceof ReviewerAccessError) {
      if (error.status === 429) res.setHeader("Retry-After", "900");
      res.status(error.status).json({ error: error.message }); return;
    }
    // Do not log SDK errors, request bodies, email addresses, passwords or tickets.
    req.log.error({ operation: "reviewer_sign_in" }, "Reviewer sign-in failed");
    res.status(503).json({ error: "Reviewer sign-in is unavailable. Please contact the app owner." });
  }
});

export default router;

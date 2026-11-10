import { Router, type Request, type Response } from "express";
import { pool } from "@workspace/db";
import {
  RequestAccountDeletionBody, GetMyAccountDeletionRequestsResponse,
  GetAccountDeletionQueueResponse, ReviewAccountDeletionRequestBody,
  ReviewAccountDeletionRequestResponse,
} from "@workspace/api-zod";
import { currentUserId, getAdminEmail } from "../lib/collectorAccess";
import {
  deletionRecord, DeletionRequestError, reviewDeletionRequest,
  submitDeletionRequest, type DeletionRow,
} from "../lib/accountDeletion";

const router = Router();

// No member-profile, current-terms, or membership gate: deletion requests must
// remain reachable even when the member cannot enter the rest of the app.
router.use("/account-deletion", (_req, res, next) => {
  if (res.headersSent) return;
  res.setHeader("Cache-Control", "private, no-store");
  next();
});

function sameOrigin(req: Request, res: Response) {
  const origin = req.get("origin");
  if (!origin) return true; // Non-browser clients; authorization still applies.
  const host = req.get("x-forwarded-host")?.split(",")[0].trim() ?? req.get("host");
  try { if (new URL(origin).host === host) return true; } catch { /* reject */ }
  res.status(403).json({ error: "Submit this request from the app website." });
  return false;
}

async function requireOwner(req: Request, res: Response) {
  if (await getAdminEmail(req)) return true;
  res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." });
  return false;
}

router.post("/account-deletion/requests", async (req, res): Promise<void> => {
  if (!sameOrigin(req, res)) return;
  if (!req.is("application/json")) {
    res.status(415).json({ error: "A JSON request is required." }); return;
  }
  const parsed = RequestAccountDeletionBody.safeParse(req.body);
  if (!parsed.success || parsed.data.confirmed !== true || !parsed.data.email.trim()) {
    res.status(400).json({ error: "Enter a valid email and confirm that you request account and associated-data deletion." }); return;
  }
  const client = await pool.connect();
  try {
    const receipt = await submitDeletionRequest(client, parsed.data, currentUserId(req));
    res.status(202).json(receipt);
  } catch (error) {
    if (error instanceof DeletionRequestError) {
      res.status(error.status).json({ error: error.message }); return;
    }
    req.log.error({ operation: "submit_account_deletion" }, "Account deletion request could not be saved");
    res.status(503).json({ error: "Your request could not be saved. Please try again." });
  } finally { client.release(); }
});

router.get("/account-deletion/mine", async (req, res): Promise<void> => {
  const memberId = currentUserId(req);
  if (!memberId) { res.status(401).json({ error: "Sign in to view your requests." }); return; }
  const { rows } = await pool.query<DeletionRow>(
    "SELECT * FROM account_deletion_requests WHERE member_id=$1 ORDER BY created_at DESC LIMIT 100", [memberId],
  );
  res.json(GetMyAccountDeletionRequestsResponse.parse(rows.map(deletionRecord)));
});

router.get("/account-deletion/admin/requests", async (req, res): Promise<void> => {
  if (!(await requireOwner(req, res))) return;
  const { rows } = await pool.query<DeletionRow>(
    `SELECT * FROM account_deletion_requests
     ORDER BY CASE WHEN status IN ('received','in_review') THEN 0 ELSE 1 END, created_at DESC LIMIT 1000`,
  );
  res.json(GetAccountDeletionQueueResponse.parse(rows.map(deletionRecord)));
});

router.patch("/account-deletion/admin/requests/:id", async (req, res): Promise<void> => {
  if (!sameOrigin(req, res) || !(await requireOwner(req, res))) return;
  const parsed = ReviewAccountDeletionRequestBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Provide a valid review." }); return; }
  const id = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
  const client = await pool.connect();
  try {
    const updated = await reviewDeletionRequest(client, id, currentUserId(req)!, parsed.data);
    res.json(ReviewAccountDeletionRequestResponse.parse(updated));
  } catch (error) {
    if (error instanceof DeletionRequestError) {
      res.status(error.status).json({ error: error.message }); return;
    }
    req.log.error({ operation: "review_account_deletion" }, "Deletion request review could not be saved");
    res.status(503).json({ error: "The review could not be saved. Please try again." });
  } finally { client.release(); }
});

export default router;

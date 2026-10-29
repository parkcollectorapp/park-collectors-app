import { Router } from "express";
import { pool } from "@workspace/db";
import { currentUserId } from "../lib/collectorAccess";
import { referralDashboard, runReferralRewards } from "../lib/referrals";
import { logger } from "../lib/logger";

const router = Router();
router.get("/collectors/referrals", async (req,res) => {
  if (res.headersSent) return;
  res.setHeader("Cache-Control","private, no-store");
  const id = currentUserId(req);
  if (!id) { res.status(401).json({error:"Sign in is required."}); return; }
  const client = await pool.connect();
  try {
    const dashboard = await referralDashboard(client,id);
    if (!dashboard) { res.status(403).json({error:"Complete your collector profile first."}); return; }
    res.json(dashboard);
  } finally { client.release(); }
  void runReferralRewards().catch(() => logger.warn("Referral reward check could not finish; automatic retry remains scheduled."));
});
export default router;

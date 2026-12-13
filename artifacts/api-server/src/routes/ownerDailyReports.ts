import { Router } from "express";
import { researchTokenMatches } from "../lib/releaseResearch";
import { runOwnerDailyReports } from "../lib/ownerDailyReports";
import { logger } from "../lib/logger";

const router = Router();
const internalPath = "/internal/owner-daily-reports";

router.use(internalPath, (req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!process.env.RELEASE_RESEARCH_TOKEN || process.env.RELEASE_RESEARCH_TOKEN.length < 32) {
    res.status(503).json({ error: "Daily report scheduler authorization is not configured." });
    return;
  }
  if (!researchTokenMatches(req.headers.authorization)) {
    res.status(401).json({ error: "Scheduler authorization required." });
    return;
  }
  next();
});

router.get(`${internalPath}/status`, async (_req, res) => {
  if (!process.env.POPCORN_ADMIN_EMAIL?.trim() || !process.env.POPCORN_RELEASES_FROM?.trim()) {
    res.status(503).json({ ready: false });
    return;
  }
  res.json({ ready: true });
});

router.post(`${internalPath}/run`, async (_req, res) => {
  try {
    res.json(await runOwnerDailyReports());
  } catch (error) {
    logger.error({ err: error }, "Owner daily reports failed");
    res.status(502).json({ error: error instanceof Error ? error.message : "Daily reports could not be sent." });
  }
});

export default router;

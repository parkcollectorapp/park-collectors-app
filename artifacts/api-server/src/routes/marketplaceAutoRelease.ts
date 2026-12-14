import { Router } from "express";
import { logger } from "../lib/logger";
import { researchTokenMatches } from "../lib/releaseResearch";
import { withMarketplace } from "../lib/marketplace";
import { stripeReady } from "../stripeClient";

const router = Router();
const internalPath = "/internal/marketplace-auto-release";

router.use(internalPath, (req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!process.env.RELEASE_RESEARCH_TOKEN || process.env.RELEASE_RESEARCH_TOKEN.length < 32) {
    res.status(503).json({ error: "Marketplace payout scheduler authorization is not configured." });
    return;
  }
  if (!researchTokenMatches(req.headers.authorization)) {
    res.status(401).json({ error: "Scheduler authorization required." });
    return;
  }
  next();
});

router.get(`${internalPath}/status`, (_req, res) => {
  res.json({ ready: stripeReady() });
});

router.post(`${internalPath}/run`, async (_req, res) => {
  if (!stripeReady()) {
    res.status(503).json({ error: "Marketplace payments are not ready." });
    return;
  }
  try {
    res.json(await withMarketplace(service => service.runAutomaticDeliveryReleases()));
  } catch (error) {
    logger.error({ err: error }, "Automatic marketplace delivery processing failed");
    res.status(502).json({ error: "Automatic marketplace payouts and feedback could not be checked. The scheduler can retry." });
  }
});

export default router;

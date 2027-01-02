import { Router } from "express";
import { logger } from "../lib/logger";
import { researchTokenMatches } from "../lib/releaseResearch";
import { getPrintifySetupStatus, runPrintifySetup } from "../lib/printifySetup";

const router = Router();
const internalPath = "/internal/printify-setup";

router.use(internalPath, (req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!process.env.RELEASE_RESEARCH_TOKEN || process.env.RELEASE_RESEARCH_TOKEN.length < 32) {
    res.status(503).json({ error: "Printify setup authorization is not configured." });
    return;
  }
  if (!researchTokenMatches(req.headers.authorization)) {
    res.status(401).json({ error: "Scheduler authorization required." });
    return;
  }
  next();
});

router.get(`${internalPath}/status`, async (_req, res) => {
  try {
    res.json(await getPrintifySetupStatus());
  } catch (error) {
    logger.warn({ err: error }, "Printify setup status could not be loaded");
    res.status(503).json({ error: "Printify setup status is temporarily unavailable." });
  }
});

// One setup run at a time: the seed is idempotent, but two overlapping
// runs could race its check-then-insert (the bucket-announcements guard
// is the precedent).
let setupRunning = false;

router.post(`${internalPath}/run`, async (_req, res) => {
  if (setupRunning) {
    res.status(409).json({ error: "A Printify setup run is already active." });
    return;
  }
  setupRunning = true;
  try {
    const report = await runPrintifySetup();
    if (report.status === "not_configured") {
      res.status(503).json({ error: "Printify is not configured on this service.", ...report });
      return;
    }
    // Every other outcome — including a refused shop check, a failed
    // cancellation and a failed seed — returns 200 with the full report:
    // the internal caller reads the JSON body, and a bare HTTP status
    // would hide which step stopped and (for a failed cancellation) the
    // Printify order id that needs a human.
    res.json(report);
  } catch (error) {
    logger.error({ err: error }, "Printify setup run failed");
    res.status(502).json({ error: "Printify setup could not complete. The scheduler can retry." });
  } finally {
    setupRunning = false;
  }
});

export default router;

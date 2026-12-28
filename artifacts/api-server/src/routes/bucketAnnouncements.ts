import { Router } from "express";
import { researchTokenMatches } from "../lib/releaseResearch";
import { getBucketAnnouncementStatus, runBucketAnnouncementMonitor } from "../lib/bucketAnnouncementMonitor";
import { logger } from "../lib/logger";

const router = Router();
const internalPath = "/internal/bucket-announcements";

router.use(internalPath, (req, res, next) => {
  res.setHeader("Cache-Control", "private, no-store");
  const secret = process.env.RELEASE_RESEARCH_TOKEN;
  if (!secret || secret.length < 32) {
    res.status(503).json({ error: "Bucket announcement scheduler authorization is not configured." });
    return;
  }
  if (!researchTokenMatches(req.headers.authorization, secret)) {
    res.status(401).json({ error: "Scheduler authorization required." });
    return;
  }
  next();
});

router.get(`${internalPath}/status`, async (_req, res) => {
  try {
    res.json(await getBucketAnnouncementStatus());
  } catch (error) {
    logger.warn({ err: error }, "Bucket announcement status could not be loaded");
    res.status(503).json({ error: "Bucket announcement status is temporarily unavailable." });
  }
});

router.post(`${internalPath}/run`, async (req, res) => {
  const body = req.body ?? {};
  if (!body || typeof body !== "object" || Array.isArray(body) ||
      Object.keys(body).some(key => !["dryRun", "testEmail"].includes(key)) ||
      (body.dryRun !== undefined && typeof body.dryRun !== "boolean") ||
      (body.testEmail !== undefined && (typeof body.testEmail !== "string" || body.testEmail.length > 320)) ||
      (body.testEmail !== undefined && body.dryRun !== true)) {
    res.status(400).json({ error: "Send an optional dryRun flag and use testEmail only with dryRun:true." });
    return;
  }
  if (body.testEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.testEmail.trim())) {
    res.status(400).json({ error: "Enter a valid test email address." });
    return;
  }
  try {
    const result = await runBucketAnnouncementMonitor({
      dryRun: body.dryRun === true,
      ...(body.testEmail ? { testEmail: body.testEmail.trim() } : {}),
    });
    if (result.status === "running") {
      res.status(409).json({ error: "A bucket announcement run is already active.", result });
      return;
    }
    res.json(result);
  } catch (error) {
    logger.error({ err: error }, "Bucket announcement monitor failed");
    res.status(502).json({ error: "Bucket announcement monitor could not complete." });
  }
});

export default router;

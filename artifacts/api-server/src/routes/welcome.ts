import { Router } from "express";
import { pool } from "@workspace/db";
import { currentUserId } from "../lib/collectorAccess";
import { readWelcome, dismissWelcome } from "../lib/memberWelcomes";
import { GetMemberWelcomeResponse, DismissMemberWelcomeResponse } from "@workspace/api-zod";

const router = Router();
router.use("/collectors/welcome", (req, res, next) => {
  if (res.headersSent) return;
  res.setHeader("Cache-Control", "private, no-store");
  if (!currentUserId(req)) { res.status(401).json({ error: "Sign in is required." }); return; }
  next();
});
router.get("/collectors/welcome", async (req, res): Promise<void> => {
  const client = await pool.connect();
  try { res.json(GetMemberWelcomeResponse.parse(await readWelcome(client, currentUserId(req)!))); }
  finally { client.release(); }
});
router.post("/collectors/welcome/dismiss", async (req, res): Promise<void> => {
  const client = await pool.connect();
  try { res.json(DismissMemberWelcomeResponse.parse(await dismissWelcome(client, currentUserId(req)!))); }
  finally { client.release(); }
});
export default router;

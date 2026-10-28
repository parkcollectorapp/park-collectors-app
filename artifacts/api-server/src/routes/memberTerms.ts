import { Router } from "express";
import { pool } from "@workspace/db";
import { currentUserId } from "../lib/collectorAccess";
import {
  AcceptMembershipTermsBody, GetMyTermsAgreementResponse, OptOutOfArbitrationBody,
} from "@workspace/api-zod";
import { readTermsStatus, recordTermsAcceptance, recordArbitrationOptOut, TermsAgreementError } from "../lib/memberTerms";

const router = Router();
router.use("/collectors/terms", (req, res, next) => {
  if (res.headersSent) return;
  res.setHeader("Cache-Control", "private, no-store");
  if (!currentUserId(req)) { res.status(401).json({ error: "Sign in is required." }); return; }
  next();
});
router.get("/collectors/terms", async (req, res): Promise<void> => {
  res.json(GetMyTermsAgreementResponse.parse(await readTermsStatus(pool, currentUserId(req)!)));
});
router.post("/collectors/terms", async (req, res): Promise<void> => {
  const parsed = AcceptMembershipTermsBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Check all four agreements and sign with your full name." }); return; }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const id = currentUserId(req)!;
    const profile = await client.query("SELECT id FROM collector_profiles WHERE id=$1 FOR UPDATE", [id]);
    if (!profile.rowCount) {
      await client.query("ROLLBACK");
      res.status(409).json({ error: "Complete your collector profile and agreements together first." }); return;
    }
    await recordTermsAcceptance(client, id, parsed.data);
    const status = await readTermsStatus(client, id);
    await client.query("COMMIT");
    res.json(GetMyTermsAgreementResponse.parse(status));
  } catch (error) {
    await client.query("ROLLBACK");
    if (error instanceof TermsAgreementError) { res.status(error.status).json({ error: error.message }); return; }
    throw error;
  } finally { client.release(); }
});
router.post("/collectors/terms/arbitration-opt-out", async (req, res): Promise<void> => {
  if (!OptOutOfArbitrationBody.safeParse(req.body).success) {
    res.status(400).json({ error: "Confirm your election to opt out of arbitration." }); return;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const status = await recordArbitrationOptOut(client, currentUserId(req)!);
    await client.query("COMMIT");
    res.json(GetMyTermsAgreementResponse.parse(status));
  } catch (error) {
    await client.query("ROLLBACK");
    if (error instanceof TermsAgreementError) { res.status(error.status).json({ error: error.message }); return; }
    throw error;
  } finally { client.release(); }
});
export default router;

import { Router, type Request, type Response } from "express";
import { pool } from "@workspace/db";
import {
  DismissAppFeedbackPromptResponse,
  GetAppFeedbackStatusResponse,
  GetOwnerAppFeedbackResponse,
  SubmitAppFeedbackBody,
  SubmitAppFeedbackResponse,
} from "@workspace/api-zod";
import { currentUserId, getAdminEmail } from "../lib/collectorAccess";

const router = Router();

async function requireMemberProfile(req: Request, res: Response): Promise<string | null> {
  res.setHeader("Cache-Control", "private, no-store");
  const memberId = currentUserId(req);
  if (!memberId) {
    res.status(401).json({ error: "Sign in is required." });
    return null;
  }
  const profile = await pool.query<{ id: string }>(
    "SELECT id FROM collector_profiles WHERE id=$1",
    [memberId],
  );
  if (!profile.rowCount) {
    res.status(403).json({ error: "Complete your collector profile first." });
    return null;
  }
  return memberId;
}

router.get("/collectors/app-feedback/status", async (req, res): Promise<void> => {
  try {
    const memberId = await requireMemberProfile(req, res);
    if (!memberId) return;
    const existing = await pool.query(
      "SELECT member_id FROM member_app_feedback WHERE member_id=$1",
      [memberId],
    );
    res.json(GetAppFeedbackStatusResponse.parse({ shouldPrompt: !existing.rowCount }));
  } catch (error) {
    req.log?.error({ err: error }, "Could not load app feedback prompt status");
    res.status(500).json({ error: "Feedback status could not be loaded." });
  }
});

router.post("/collectors/app-feedback", async (req, res): Promise<void> => {
  try {
    const memberId = await requireMemberProfile(req, res);
    if (!memberId) return;
    const parsed = SubmitAppFeedbackBody.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const { rating, likes, dislikes, improvements } = parsed.data;
    const saved = await pool.query(`
      INSERT INTO member_app_feedback
        (member_id,rating,likes,dislikes,improvements,submitted_at)
      VALUES ($1,$2,NULLIF(trim($3),''),NULLIF(trim($4),''),NULLIF(trim($5),''),now())
      ON CONFLICT (member_id) DO UPDATE
        SET rating=EXCLUDED.rating,likes=EXCLUDED.likes,dislikes=EXCLUDED.dislikes,
            improvements=EXCLUDED.improvements,submitted_at=now(),dismissed_at=NULL,
            email_status='pending',email_attempts=0,email_first_attempt_at=NULL,
            email_next_attempt_at=now(),email_locked_at=NULL,email_sent_at=NULL,
            email_provider_id=NULL,email_error=NULL
        WHERE member_app_feedback.submitted_at IS NULL
      RETURNING member_id`,
    [memberId, rating, likes, dislikes, improvements]);
    if (!saved.rowCount) {
      res.status(409).json({ error: "Feedback has already been submitted." });
      return;
    }
    res.json(SubmitAppFeedbackResponse.parse({ ok: true }));
  } catch (error) {
    req.log?.error({ err: error }, "Could not save member app feedback");
    res.status(500).json({ error: "Feedback could not be saved." });
  }
});

router.post("/collectors/app-feedback/dismiss", async (req, res): Promise<void> => {
  try {
    const memberId = await requireMemberProfile(req, res);
    if (!memberId) return;
    await pool.query(`
      INSERT INTO member_app_feedback (member_id,dismissed_at)
      VALUES ($1,now())
      ON CONFLICT (member_id) DO NOTHING`,
    [memberId]);
    res.json(DismissAppFeedbackPromptResponse.parse({ ok: true }));
  } catch (error) {
    req.log?.error({ err: error }, "Could not dismiss member app feedback prompt");
    res.status(500).json({ error: "Feedback prompt could not be dismissed." });
  }
});

router.get("/collectors/admin/app-feedback", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!await getAdminEmail(req)) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." });
    return;
  }
  try {
    const entries = await pool.query<{
      member_id: string;
      member_name: string;
      rating: number;
      likes: string | null;
      dislikes: string | null;
      improvements: string | null;
      submitted_at: Date | string;
      email_status: "pending" | "sending" | "retry" | "sent" | "failed";
      email_sent_at: Date | string | null;
    }>(`
      SELECT f.member_id,p.name AS member_name,f.rating,f.likes,f.dislikes,f.improvements,
        f.submitted_at,f.email_status,f.email_sent_at
      FROM member_app_feedback f
      JOIN collector_profiles p ON p.id=f.member_id
      WHERE f.submitted_at IS NOT NULL
      ORDER BY f.submitted_at DESC`);
    const submittedAt = (value: Date | string) =>
      value instanceof Date ? value.toISOString() : new Date(value).toISOString();
    const emailSentAt = (value: Date | string | null) =>
      value == null ? null : value instanceof Date ? value.toISOString() : new Date(value).toISOString();
    res.json(GetOwnerAppFeedbackResponse.parse(entries.rows.map(entry => ({
      memberId: entry.member_id,
      memberName: entry.member_name,
      rating: Number(entry.rating),
      likes: entry.likes,
      dislikes: entry.dislikes,
      improvements: entry.improvements,
      submittedAt: submittedAt(entry.submitted_at),
      emailStatus: entry.email_status,
      emailSentAt: emailSentAt(entry.email_sent_at),
    }))));
  } catch (error) {
    req.log?.error({ err: error }, "Could not load owner app feedback");
    res.status(500).json({ error: "App feedback could not be loaded." });
  }
});

export default router;

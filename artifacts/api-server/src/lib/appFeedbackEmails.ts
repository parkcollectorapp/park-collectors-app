import { ReplitConnectors } from "@replit/connectors-sdk";
import { pool, type PoolClient } from "@workspace/db";
import { appEmailSender } from "./emailSender";
import { logger } from "./logger";

const connectors = new ReplitConnectors();
type SqlClient = Pick<PoolClient, "query">;

export type AppFeedbackEmailMessage = { subject: string; text: string; html: string };
type FeedbackEmail = {
  member_id: string;
  rating: number;
  likes: string | null;
  dislikes: string | null;
  improvements: string | null;
  submitted_at: Date | string;
};
type Sender = (to: string, message: AppFeedbackEmailMessage, key: string) => Promise<string>;

const escapeHtml = (value: string) => value.replace(/[&<>"']/g,
  char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

function responseText(value: string | null) {
  return value?.trim() || "No response provided.";
}

export function buildAppFeedbackEmail(
  feedback: FeedbackEmail,
  memberName: string,
): AppFeedbackEmailMessage {
  const name = memberName.trim() || "A member";
  const submittedAt = feedback.submitted_at instanceof Date
    ? feedback.submitted_at.toISOString()
    : new Date(feedback.submitted_at).toISOString();
  const sections = [
    `Member: ${name}`,
    `Rating: ${feedback.rating}/5`,
    `Submitted: ${submittedAt}`,
    "",
    "What they like:",
    responseText(feedback.likes),
    "",
    "What they dislike:",
    responseText(feedback.dislikes),
    "",
    "How they would improve the app:",
    responseText(feedback.improvements),
    "",
    "Review all responses in the owner dashboard: https://buckets.herewegovacations.com/admin",
  ];
  const text = sections.join("\n");
  const paragraphs = [
    `<p><strong>Member:</strong> ${escapeHtml(name)}</p>`,
    `<p><strong>Rating:</strong> ${feedback.rating}/5</p>`,
    `<p><strong>Submitted:</strong> ${escapeHtml(submittedAt)}</p>`,
    `<h2>What they like</h2><p>${escapeHtml(responseText(feedback.likes))}</p>`,
    `<h2>What they dislike</h2><p>${escapeHtml(responseText(feedback.dislikes))}</p>`,
    `<h2>How they would improve the app</h2><p>${escapeHtml(responseText(feedback.improvements))}</p>`,
  ].join("");
  return {
    subject: `New app feedback — ${feedback.rating}/5`,
    text,
    html: `<!doctype html><html><body style="margin:0;padding:24px;background:#111027;color:#f8f5ff;font-family:Arial,sans-serif"><main style="max-width:600px;margin:auto;padding:26px;border:1px solid #b99b50;border-radius:16px;background:#191832"><h1 style="font-family:Georgia,serif;color:#f2dfa3;font-size:26px">New app feedback</h1>${paragraphs}<p><a href="https://buckets.herewegovacations.com/admin" style="display:inline-block;padding:13px 20px;background:#d7b85f;color:#201b31;border-radius:24px;text-decoration:none">Open owner dashboard</a></p><p style="font-size:12px;color:#b8b2c5">The Park Collectors App</p></main></body></html>`,
  };
}

async function sendOwnerFeedbackEmail(
  to: string,
  message: AppFeedbackEmailMessage,
  key: string,
) {
  const from = appEmailSender();
  if (!from) throw new Error("App feedback email sender is not configured.");
  const response = await connectors.proxy("resend", "/emails", {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body: { from, to, ...message },
  });
  if (!response.ok) throw new Error(`Resend rejected app feedback email (HTTP ${response.status}).`);
  const body = await response.json() as { id?: string };
  if (!body.id) throw new Error("Resend did not confirm the app feedback email.");
  return body.id;
}

export async function processAppFeedbackEmailQueue(
  client: SqlClient,
  send: Sender = sendOwnerFeedbackEmail,
) {
  await client.query(`UPDATE member_app_feedback SET email_status='retry',email_locked_at=NULL
    WHERE email_status='sending' AND email_locked_at < now()-interval '5 minutes'`);
  await client.query(`UPDATE member_app_feedback SET email_status='failed',email_locked_at=NULL,
    email_error='Automatic retry window expired; review the saved response in the owner dashboard.'
    WHERE submitted_at IS NOT NULL AND email_status IN ('pending','retry')
      AND email_first_attempt_at < now()-interval '23 hours'`);

  const recipient = process.env.POPCORN_ADMIN_EMAIL?.trim();
  for (let i = 0; i < 10; i++) {
    const { rows: [feedback] } = await client.query<FeedbackEmail & { email_attempts: number }>(`
      UPDATE member_app_feedback SET email_status='sending',email_locked_at=now(),
        email_first_attempt_at=COALESCE(email_first_attempt_at,now()),
        email_attempts=email_attempts+1,email_error=NULL
      WHERE member_id=(
        SELECT member_id FROM member_app_feedback
        WHERE submitted_at IS NOT NULL AND email_status IN ('pending','retry')
          AND email_next_attempt_at<=now()
        ORDER BY submitted_at,member_id FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING member_id,rating,likes,dislikes,improvements,submitted_at,email_attempts`);
    if (!feedback) break;

    try {
      if (!recipient) throw new Error("Owner feedback recipient is not configured.");
      const { rows: [profile] } = await client.query<{ name: string }>(
        "SELECT name FROM collector_profiles WHERE id=$1", [feedback.member_id]);
      if (!profile) throw new Error("Feedback member profile is unavailable.");
      const message = buildAppFeedbackEmail(feedback, profile.name);
      const providerId = await send(recipient, message, `owner-app-feedback-${feedback.member_id}`);
      await client.query(`UPDATE member_app_feedback SET email_status='sent',email_sent_at=now(),
        email_provider_id=$2,email_locked_at=NULL,email_error=NULL WHERE member_id=$1`,
      [feedback.member_id, providerId]);
    } catch (error) {
      const detail = error instanceof Error && /^(Owner feedback recipient is not configured\.|App feedback email sender is not configured\.|Resend rejected app feedback email \(HTTP \d+\)\.|Resend did not confirm the app feedback email\.|Feedback member profile is unavailable\.)$/.test(error.message)
        ? error.message
        : "App feedback email delivery could not be confirmed.";
      const retrySeconds = Math.min(3600, 30 * 2 ** Math.min(feedback.email_attempts, 7));
      await client.query(`UPDATE member_app_feedback SET email_status='retry',email_locked_at=NULL,
        email_error=$2,email_next_attempt_at=now()+($3 * interval '1 second')
        WHERE member_id=$1`,
      [feedback.member_id, detail, retrySeconds]);
      logger.warn({ attempts: feedback.email_attempts }, "App feedback email queued for retry");
    }
  }
}

let started = false;
let busy = false;

export function startAppFeedbackEmailWorker() {
  if (started) return;
  started = true;
  const run = async () => {
    if (busy) return;
    busy = true;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await processAppFeedbackEmailQueue(client);
    } catch (error) {
      logger.error({ err: error }, "App feedback email queue processing failed");
    } finally {
      client?.release();
      busy = false;
    }
  };
  setInterval(() => void run(), 15_000).unref();
  void run();
}

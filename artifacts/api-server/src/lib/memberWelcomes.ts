import { ReplitConnectors } from "@replit/connectors-sdk";
import { appEmailSender } from "./emailSender";
import { pool, type PoolClient } from "@workspace/db";
import { logger } from "./logger";
import { welcomeEmail, welcomeSubject } from "./welcomeContent";
import { processSignupNotifications } from "./memberSignupNotifications";

const connectors = new ReplitConnectors();
let busy = false;
let started = false;
type WelcomeSender = (email: string, message: string, key: string) => Promise<void>;

async function sendWelcome(email: string, message: string, key: string) {
  const from = appEmailSender();
  if (!from) throw new Error("POPCORN_RELEASES_FROM is not configured.");
  const response = await connectors.proxy("resend", "/emails", {
    method: "POST", headers: { "Idempotency-Key": key },
    body: { from, to: email, ...welcomeEmail(message) },
  });
  if (!response.ok) throw new Error(`Welcome email rejected by Resend (HTTP ${response.status}).`);
}

export async function readWelcome(client: PoolClient, memberId: string) {
  const { rows: [row] } = await client.query(
    "SELECT message FROM member_welcomes WHERE member_id=$1 AND dismissed_at IS NULL", [memberId]);
  return { subject: welcomeSubject, message: row?.message ?? null };
}

export async function dismissWelcome(client: PoolClient, memberId: string) {
  await client.query(`UPDATE member_welcomes SET dismissed_at=COALESCE(dismissed_at,now())
    WHERE member_id=$1`, [memberId]);
  return { subject: welcomeSubject, message: null };
}

// Injected client/sender allow isolated tests without emailing real members.
export async function processWelcomeQueue(client: PoolClient, send: WelcomeSender = sendWelcome) {
  await client.query(`UPDATE member_welcomes SET status='retry',locked_at=NULL
    WHERE status='sending' AND locked_at < now()-interval '5 minutes'`);
  // Resend deduplicates keys for 24 hours. Never automatically resend an
  // uncertain delivery outside that window, even after a long server outage.
  await client.query(`UPDATE member_welcomes SET status='failed',locked_at=NULL,
    last_error='Delivery uncertain; automatic retry window expired.'
    WHERE status IN ('pending','retry') AND first_attempt_at < now()-interval '23 hours'`);
  for (let i = 0; i < 10; i++) {
    const { rows: [row] } = await client.query(`UPDATE member_welcomes SET
      status='sending',locked_at=now(),first_attempt_at=COALESCE(first_attempt_at,now()),
      attempts=attempts+1 WHERE member_id=(
        SELECT member_id FROM member_welcomes WHERE status IN ('pending','retry')
          AND next_attempt_at<=now() ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING member_id,message,attempts`);
    if (!row) break;
    try {
      const { rows: [profile] } = await client.query(
        "SELECT email FROM collector_profiles WHERE id=$1", [row.member_id]);
      if (!profile) continue; // Profile deletion cascades to its welcome.
      await send(profile.email, row.message, `member-welcome-${row.member_id}`);
      await client.query(`UPDATE member_welcomes SET status='sent',email_sent_at=now(),
        locked_at=NULL,last_error=NULL WHERE member_id=$1`, [row.member_id]);
    } catch {
      await client.query(`UPDATE member_welcomes SET status='retry',locked_at=NULL,
        last_error='Email delivery failed; will retry.',
        next_attempt_at=now()+($2 * interval '1 second') WHERE member_id=$1`,
      [row.member_id, Math.min(3600, 30 * 2 ** Math.min(row.attempts, 7))]);
      logger.warn("Welcome email delivery failed; queued for retry");
    }
  }
}

export function startWelcomeWorker() {
  if (started) return;
  started = true;
  async function run() {
    if (busy) return;
    busy = true;
    const client = await pool.connect().catch(() => null);
    try {
      if (client) {
        await processWelcomeQueue(client).catch(err => logger.error({ err }, "Welcome queue processing failed"));
        await processSignupNotifications(client);
      }
    } catch (err) { logger.error({ err }, "Welcome queue processing failed"); }
    finally { client?.release(); busy = false; }
  }
  setInterval(() => void run(), 15_000).unref();
  void run();
}

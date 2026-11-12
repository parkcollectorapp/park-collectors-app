import { ReplitConnectors } from "@replit/connectors-sdk";
import { appEmailSender } from "./emailSender";
import type { PoolClient } from "@workspace/db";
import { logger } from "./logger";

const connectors = new ReplitConnectors();
type SignupProfile = { name: string; member_type: string | null; member_number: number; joined_at: Date };
type Notification = { subject: string; text: string };
type Sender = (message: Notification, idempotencyKey: string) => Promise<void>;

export function signupNotification(profile: SignupProfile): Notification {
  return {
    subject: "New member joined The Park Collectors App!",
    text: [
      "A new member has completed sign-up.",
      `Name: ${profile.name}`,
      `Member type: ${profile.member_type === "Disney Shopper" ? "Reseller" : profile.member_type ?? "Not specified"}`,
      `Member number: ${profile.member_number}`,
      `Joined: ${new Date(profile.joined_at).toISOString()}`,
      "", "You can find this member in the app's Collectors area.",
    ].join("\n"),
  };
}

async function sendNotification(message: Notification, key: string) {
  const to = process.env.POPCORN_ADMIN_EMAIL?.trim();
  const from = appEmailSender();
  if (!to || !from) throw new Error("Owner notification email settings are not configured.");
  const response = await connectors.proxy("resend", "/emails", {
    method: "POST", headers: { "Idempotency-Key": key },
    body: { from, to, ...message },
  });
  if (!response.ok) throw new Error(`Owner notification rejected by Resend (HTTP ${response.status}).`);
}

// Independent from welcome emails and release-alert preferences. The unique
// member ID and provider idempotency key prevent repeat sign-ins/edits/retries
// from producing duplicate notifications.
export async function processSignupNotifications(client: PoolClient, send: Sender = sendNotification) {
  await client.query(`UPDATE member_signup_notifications SET status='retry',locked_at=NULL
    WHERE status='sending' AND locked_at < now()-interval '5 minutes'`);
  await client.query(`UPDATE member_signup_notifications SET status='failed',locked_at=NULL,
    last_error='Delivery uncertain; automatic retry window expired.'
    WHERE status IN ('pending','retry') AND first_attempt_at < now()-interval '23 hours'`);
  for (let i = 0; i < 10; i++) {
    const { rows: [row] } = await client.query(`UPDATE member_signup_notifications SET
      status='sending',locked_at=now(),first_attempt_at=COALESCE(first_attempt_at,now()),
      attempts=attempts+1 WHERE member_id=(
        SELECT member_id FROM member_signup_notifications WHERE status IN ('pending','retry')
        AND next_attempt_at<=now() ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING member_id,attempts`);
    if (!row) break;
    try {
      const { rows: [profile] } = await client.query<SignupProfile>(
        "SELECT name,member_type,member_number,joined_at FROM collector_profiles WHERE id=$1", [row.member_id]);
      if (!profile) continue;
      await send(signupNotification(profile), `owner-member-signup-${row.member_id}`);
      await client.query(`UPDATE member_signup_notifications SET status='sent',sent_at=now(),
        locked_at=NULL,last_error=NULL WHERE member_id=$1`, [row.member_id]);
    } catch {
      await client.query(`UPDATE member_signup_notifications SET status='retry',locked_at=NULL,
        last_error='Owner notification email failed; will retry.',
        next_attempt_at=now()+($2 * interval '1 second') WHERE member_id=$1`,
      [row.member_id, Math.min(3600, 30 * 2 ** Math.min(row.attempts, 7))]);
      logger.warn("New-member owner notification failed; queued for retry");
    }
  }
}

import { ReplitConnectors } from "@replit/connectors-sdk";
import { appEmailSender } from "./emailSender";
import { pool, type PoolClient } from "@workspace/db";
import { logger } from "./logger";
import { buildMarketplaceEmail, type MarketplaceEmailEvent, type MarketplaceEmailMessage } from "./marketplaceEmailContent";
import { enqueueSaleNotification } from "./memberNotifications";
import { issueGuestOrderToken } from "./marketplaceGuestAccess";

type SqlClient = Pick<PoolClient, "query">;
type Sender = (email: string, message: MarketplaceEmailMessage, key: string) => Promise<string>;
const connectors = new ReplitConnectors();
let started = false;
let busy = false;

// Called inside the order's transaction: no email for unverified payments,
// failed shipment saves, rolled-back delivery, or historical orders.
export async function enqueueMarketplaceEmails(client: SqlClient, orderId: string, event: MarketplaceEmailEvent, revision?: string) {
  const { rows: [order] } = await client.query(`
    SELECT o.*,coalesce(b.name,o.shipping_details->>'name','Guest buyer') AS buyer_name,
      coalesce(b.email,o.buyer_email) AS buyer_email,s.name AS seller_name,s.email AS seller_email,
      EXISTS(SELECT 1 FROM buckets WHERE id=o.bucket_id) AS is_catalog_bucket
    FROM marketplace_orders o LEFT JOIN collector_profiles b ON b.id=o.buyer_id
      JOIN collector_profiles s ON s.id=o.seller_id WHERE o.id=$1`, [orderId]);
  if (!order) throw new Error("Cannot queue marketplace email for a missing order.");
  if (event === "paid") await enqueueSaleNotification(client,order.seller_id,orderId);
  for (const role of ["buyer", "seller"] as const) {
    if (event === "delivery_review" && role !== "buyer") continue;
    const email = order[`${role}_email`]?.trim();
    if (!email) continue;
    const id = `market-order:${orderId}:${event}:${role}${revision?`:${revision}`:""}`;
    const guestAccessUrl = role === "buyer" && !order.buyer_id
      ? `https://buckets.herewegovacations.com/guest-order?order=${encodeURIComponent(orderId)}&token=${encodeURIComponent(await issueGuestOrderToken(client, orderId))}`
      : null;
    const message = buildMarketplaceEmail({ ...order, guest_access_url: guestAccessUrl }, event, role, order[`${role}_name`] ?? "");
    await client.query(`INSERT INTO marketplace_email_deliveries
      (id,order_id,member_id,event,recipient_role,email,message)
      VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (id) DO NOTHING`,
    [id, orderId, order[`${role}_id`], event, role, email, JSON.stringify(message)]);
  }
}

async function sendMarketplaceEmail(email: string, message: MarketplaceEmailMessage, key: string) {
  const from = appEmailSender();
  if (!from) throw new Error("Marketplace email sender is not configured.");
  const response = await connectors.proxy("resend", "/emails", {
    method: "POST", headers: { "Idempotency-Key": key },
    body: { from, to: email, ...message },
  });
  // Do not store provider response text, which may contain member contact data.
  if (!response.ok) throw new Error(`Resend marketplace email rejected (HTTP ${response.status}).`);
  const body = await response.json() as { id?: string };
  if (!body.id) throw new Error("Resend did not confirm a marketplace email ID.");
  return body.id;
}

export async function processMarketplaceEmailQueue(client: SqlClient, send: Sender = sendMarketplaceEmail) {
  await client.query(`UPDATE marketplace_email_deliveries SET status='retry',locked_at=NULL
    WHERE status='sending' AND locked_at < now()-interval '5 minutes'`);
  // Resend retains idempotency keys for 24h. Stop uncertain retries earlier,
  // rather than risk sending duplicate mail after an extended outage.
  await client.query(`UPDATE marketplace_email_deliveries SET status='failed',locked_at=NULL,
    last_error='Automatic retry window expired; owner review required.'
    WHERE status IN ('pending','retry') AND first_attempt_at < now()-interval '23 hours'`);
  for (let i = 0; i < 10; i++) {
    const { rows: [row] } = await client.query(`UPDATE marketplace_email_deliveries
      SET status='sending',locked_at=now(),first_attempt_at=COALESCE(first_attempt_at,now()),attempts=attempts+1
      WHERE id=(SELECT id FROM marketplace_email_deliveries
        WHERE status IN ('pending','retry') AND next_attempt_at<=now()
        ORDER BY created_at,id FOR UPDATE SKIP LOCKED LIMIT 1)
      RETURNING id,email,message,attempts`);
    if (!row) break;
    try {
      const providerId = await send(row.email, row.message, row.id);
      await client.query(`UPDATE marketplace_email_deliveries SET status='sent',sent_at=now(),
        provider_id=$2,locked_at=NULL,last_error=NULL WHERE id=$1`, [row.id, providerId]);
    } catch (error) {
      const detail = error instanceof Error && /^(Resend marketplace email rejected \(HTTP \d+\)\.|Marketplace email sender is not configured\.|Resend did not confirm a marketplace email ID\.)$/.test(error.message)
        ? error.message : "Marketplace email delivery could not be confirmed.";
      await client.query(`UPDATE marketplace_email_deliveries SET status='retry',locked_at=NULL,
        last_error=$2,next_attempt_at=now()+make_interval(secs => $3) WHERE id=$1`,
      [row.id, detail, Math.min(3600, 30 * 2 ** Math.min(row.attempts, 7))]);
      logger.warn({ deliveryId: row.id, reason: detail }, "Marketplace email will be retried");
    }
    // Leave headroom for welcome and release emails on the same Resend account.
    if (send === sendMarketplaceEmail) await new Promise(resolve => setTimeout(resolve, 250));
  }
}

export function startMarketplaceEmailWorker() {
  if (started) return;
  started = true;
  const run = async () => {
    if (busy) return;
    busy = true;
    let client: PoolClient | undefined;
    try {
      client = await pool.connect();
      await processMarketplaceEmailQueue(client);
    } catch (error) {
      logger.error({ err: error }, "Marketplace email queue processing failed");
    } finally { client?.release(); busy = false; }
  };
  setInterval(() => void run(), 15_000).unref();
  void run();
}

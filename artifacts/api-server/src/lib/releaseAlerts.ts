import { ReplitConnectors } from "@replit/connectors-sdk";
import { and, asc, eq, lte, lt, or } from "drizzle-orm";
import {
  bucketsTable,
  collectorProfilesTable,
  db,
  releaseAlertDeliveriesTable,
} from "@workspace/db";
import { logger } from "./logger";

const connectors = new ReplitConnectors();
const SEND_INTERVAL_MS = 15_000;
const BATCH_SIZE = 25;
const MAX_RETRY_DELAY_MS = 12 * 60 * 60 * 1000;
let workerStarted = false;
let workerBusy = false;

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function appBucketUrl(bucketId: string): string {
  const domain =
    process.env.REPLIT_DOMAINS?.split(",")[0]?.trim() ||
    process.env.REPLIT_DEV_DOMAIN?.trim();
  if (!domain) throw new Error("App domain is not configured.");
  const origin = domain.startsWith("http") ? domain : `https://${domain}`;
  return new URL(
    `/bucket/${encodeURIComponent(bucketId)}`,
    origin,
  ).toString();
}

function releaseEmailHtml(bucket: {
  name: string;
  releaseDate: string | null;
  destination: string;
  park: string;
  imageUrl: string | null;
  id: string;
}): string {
  const link = escapeHtml(appBucketUrl(bucket.id));
  const name = escapeHtml(bucket.name);
  const park = escapeHtml(bucket.park);
  const destination = escapeHtml(bucket.destination);
  const date = bucket.releaseDate
    ? escapeHtml(bucket.releaseDate)
    : "Date not listed";
  const photo =
    bucket.imageUrl && /^https?:\/\//i.test(bucket.imageUrl)
      ? `<img src="${escapeHtml(bucket.imageUrl)}" alt="${name}" style="display:block;max-width:100%;max-height:320px;margin:20px auto;border-radius:12px" />`
      : "";

  return `<!doctype html><html><body style="margin:0;background:#111027;color:#f8f5ff;font-family:Arial,sans-serif;padding:28px"><main style="max-width:600px;margin:0 auto;border:1px solid #b99b50;border-radius:18px;background:#191832;padding:28px"><p style="margin:0;color:#e6ca79;letter-spacing:.12em;text-transform:uppercase;font-size:12px">New popcorn bucket release</p><h1 style="font-family:Georgia,serif;font-size:32px;color:#f2dfa3;font-weight:normal">${name}</h1>${photo}<p style="line-height:1.6;color:#e2dced"><strong>Destination:</strong> ${destination}<br /><strong>Park:</strong> ${park}<br /><strong>Release date:</strong> ${date}</p><p><a href="${link}" style="display:inline-block;background:#d7b85f;color:#201b31;padding:13px 20px;border-radius:999px;text-decoration:none;font-weight:bold">View this bucket</a></p><p style="margin-top:26px;color:#b8b2c5;font-size:12px">You receive this email because release alerts are enabled in your collector account. You can turn them off in Account settings.</p></main></body></html>`;
}

async function sendAlertEmail(delivery: {
  id: number;
  memberId: string;
  email: string;
  releaseEmails: boolean;
  bucketId: string;
  bucketName: string;
  releaseDate: string | null;
  destination: string;
  park: string;
  imageUrl: string | null;
  attempts: number;
  status: string;
}): Promise<void> {
  const from = process.env.POPCORN_RELEASES_FROM?.trim();
  if (!from) throw new Error("POPCORN_RELEASES_FROM is not configured.");

  const response = await connectors.proxy("resend", "/emails", {
    method: "POST",
    headers: {
      "Idempotency-Key": `release-alert-${delivery.bucketId}-${delivery.memberId}`,
    },
    body: {
      from,
      to: delivery.email,
      subject: `New bucket release: ${delivery.bucketName}`,
      html: releaseEmailHtml({
        id: delivery.bucketId,
        name: delivery.bucketName,
        releaseDate: delivery.releaseDate,
        destination: delivery.destination,
        park: delivery.park,
        imageUrl: delivery.imageUrl,
      }),
      text: [
        `New popcorn bucket release: ${delivery.bucketName}`,
        `Destination: ${delivery.destination}`,
        `Park: ${delivery.park}`,
        `Release date: ${delivery.releaseDate ?? "Date not listed"}`,
        `View it: ${appBucketUrl(delivery.bucketId)}`,
        "You can turn release alerts off in your collector account settings.",
      ].join("\n"),
    },
  });

  if (!response.ok) {
    throw new Error(`Resend returned HTTP ${response.status}.`);
  }
}

async function resetStaleDeliveries(): Promise<void> {
  const staleBefore = new Date(Date.now() - 5 * 60 * 1000);
  await db
    .update(releaseAlertDeliveriesTable)
    .set({
      status: "retry",
      lockedAt: null,
      nextAttemptAt: new Date(),
      lastError: "Recovered an interrupted delivery attempt.",
    })
    .where(
      and(
        eq(releaseAlertDeliveriesTable.status, "sending"),
        lt(releaseAlertDeliveriesTable.lockedAt, staleBefore),
      ),
    );
}

async function deliverPendingAlerts(): Promise<void> {
  if (workerBusy) return;
  workerBusy = true;
  try {
    await resetStaleDeliveries();
    const due = await db
      .select({
        id: releaseAlertDeliveriesTable.id,
        memberId: releaseAlertDeliveriesTable.memberId,
        bucketId: releaseAlertDeliveriesTable.bucketId,
        attempts: releaseAlertDeliveriesTable.attempts,
        status: releaseAlertDeliveriesTable.status,
        email: collectorProfilesTable.email,
        releaseEmails: collectorProfilesTable.releaseEmails,
        bucketName: bucketsTable.name,
        releaseDate: bucketsTable.releaseDate,
        destination: bucketsTable.destination,
        park: bucketsTable.park,
        imageUrl: bucketsTable.imageUrl,
      })
      .from(releaseAlertDeliveriesTable)
      .innerJoin(
        collectorProfilesTable,
        eq(releaseAlertDeliveriesTable.memberId, collectorProfilesTable.id),
      )
      .innerJoin(
        bucketsTable,
        eq(releaseAlertDeliveriesTable.bucketId, bucketsTable.id),
      )
      .where(
        and(
          or(
            eq(releaseAlertDeliveriesTable.status, "pending"),
            eq(releaseAlertDeliveriesTable.status, "retry"),
          ),
          lte(releaseAlertDeliveriesTable.nextAttemptAt, new Date()),
        ),
      )
      .orderBy(asc(releaseAlertDeliveriesTable.createdAt))
      .limit(BATCH_SIZE);

    for (const delivery of due) {
      const [claimed] = await db
        .update(releaseAlertDeliveriesTable)
        .set({
          status: "sending",
          attempts: delivery.attempts + 1,
          lockedAt: new Date(),
          lastError: null,
        })
        .where(
          and(
            eq(releaseAlertDeliveriesTable.id, delivery.id),
            eq(releaseAlertDeliveriesTable.status, delivery.status),
            lte(releaseAlertDeliveriesTable.nextAttemptAt, new Date()),
          ),
        )
        .returning({ id: releaseAlertDeliveriesTable.id });
      if (!claimed) continue;

      if (!delivery.releaseEmails) {
        await db
          .update(releaseAlertDeliveriesTable)
          .set({ status: "skipped", lockedAt: null })
          .where(eq(releaseAlertDeliveriesTable.id, delivery.id));
        continue;
      }

      try {
        await sendAlertEmail(delivery);
        await db
          .update(releaseAlertDeliveriesTable)
          .set({ status: "sent", sentAt: new Date(), lockedAt: null })
          .where(eq(releaseAlertDeliveriesTable.id, delivery.id));
        logger.info(
          { deliveryId: delivery.id, bucketId: delivery.bucketId },
          "Sent new-release email alert",
        );
      } catch (error) {
        const attempts = delivery.attempts + 1;
        const retryDelay = Math.min(
          60_000 * 2 ** Math.min(attempts - 1, 10),
          MAX_RETRY_DELAY_MS,
        );
        const reason =
          error instanceof Error ? error.message.slice(0, 500) : "Email send failed.";
        await db
          .update(releaseAlertDeliveriesTable)
          .set({
            status: "retry",
            lockedAt: null,
            nextAttemptAt: new Date(Date.now() + retryDelay),
            lastError: reason,
          })
          .where(eq(releaseAlertDeliveriesTable.id, delivery.id));
        logger.warn(
          { deliveryId: delivery.id, bucketId: delivery.bucketId, attempts, reason },
          "New-release email alert will be retried",
        );
      }
    }
  } catch (error) {
    logger.error({ error }, "Could not process release email alert queue");
  } finally {
    workerBusy = false;
  }
}

export function startReleaseAlertWorker(): void {
  if (workerStarted) return;
  workerStarted = true;
  const timer = setInterval(() => void deliverPendingAlerts(), SEND_INTERVAL_MS);
  timer.unref();
  void deliverPendingAlerts();
}

export function wakeReleaseAlertWorker(): void {
  void deliverPendingAlerts();
}

import { ReplitConnectors } from "@replit/connectors-sdk";
import { appEmailSender } from "./emailSender";
import { and, asc, eq, lte, lt, or } from "drizzle-orm";
import {
  bucketsTable,
  collectorProfilesTable,
  db,
  releaseAlertDeliveriesTable,
} from "@workspace/db";
import { getMembership } from "./membershipAccess";
import { logger } from "./logger";
import { buildReleaseEmail } from "./releaseEmailContent";
import { loadCatalogDesigns } from "./catalogDesignStore";
import { hasCurrentNewDesignConfirmation } from "./releaseAlertSafety";

const connectors = new ReplitConnectors();
const SEND_INTERVAL_MS = 15_000;
const BATCH_SIZE = 25;
const MAX_RETRY_DELAY_MS = 12 * 60 * 60 * 1000;
let workerStarted = false;
let workerBusy = false;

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
  const from = appEmailSender();
  if (!from) throw new Error("POPCORN_RELEASES_FROM is not configured.");

  const response = await connectors.proxy("resend", "/emails", {
    method: "POST",
    headers: {
      "Idempotency-Key": `release-alert-${delivery.bucketId}-${delivery.memberId}`,
    },
    body: {
      from,
      to: delivery.email,
      ...buildReleaseEmail({
        id: delivery.bucketId,
        name: delivery.bucketName,
        releaseDate: delivery.releaseDate,
        destination: delivery.destination,
        park: delivery.park,
        imageUrl: delivery.imageUrl,
      }),
    },
  });

  if (!response.ok) {
    const detail = await response.json().catch(() => ({})) as { message?: string };
    throw new Error(`Resend returned HTTP ${response.status}: ${detail.message?.slice(0, 300) ?? "Email rejected."}`);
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

export async function deliverPendingAlerts(): Promise<void> {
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
        newDesignConfirmedAt: releaseAlertDeliveriesTable.newDesignConfirmedAt,
        newDesignConfirmedBy: releaseAlertDeliveriesTable.newDesignConfirmedBy,
        confirmedDesignReleaseIds: releaseAlertDeliveriesTable.confirmedDesignReleaseIds,
        email: collectorProfilesTable.email,
        releaseEmails: collectorProfilesTable.releaseEmails,
      })
      .from(releaseAlertDeliveriesTable)
      .innerJoin(
        collectorProfilesTable,
        eq(releaseAlertDeliveriesTable.memberId, collectorProfilesTable.id),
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
    const catalogRecords = due.length ? await db.select().from(bucketsTable) : [];
    const releaseDesigns = due.length
      ? (await loadCatalogDesigns()).upcomingDesigns(catalogRecords)
      : [];
    const upcomingByDesignId = new Map(releaseDesigns.map((design) => [design.id, design]));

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

      const design = upcomingByDesignId.get(delivery.bucketId);
      const confirmed = hasCurrentNewDesignConfirmation(delivery, design);
      const membership = await getMembership(delivery.memberId);
      if (!confirmed || !delivery.releaseEmails || !delivery.email.trim() || !design ||
          !membership?.hasAccess) {
        await db
          .update(releaseAlertDeliveriesTable)
          .set({
            status: "skipped", lockedAt: null,
            lastError: !confirmed
              ? "Owner confirmation is missing or the reviewed design group changed."
              : "Member opted out, membership inactive, email missing, or design is no longer upcoming.",
          })
          .where(eq(releaseAlertDeliveriesTable.id, delivery.id));
        continue;
      }

      try {
        await sendAlertEmail({
          ...delivery,
          bucketName: design.name,
          releaseDate: design.releaseDate,
          destination: design.destination,
          park: design.park,
          imageUrl: design.imageUrl,
        });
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

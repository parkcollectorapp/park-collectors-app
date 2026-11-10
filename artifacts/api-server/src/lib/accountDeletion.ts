import { randomUUID } from "node:crypto";
import type { PoolClient } from "@workspace/db";

export const deletionReceipt = {
  message: "Your deletion request has been received. Your account has not been deleted. The owner will verify account ownership and contact you about fulfillment and any required retention.",
};
export const deletionStatuses = ["received", "in_review", "completed", "unable_to_verify"] as const;

export type DeletionRow = {
  id: string; member_id: string | null; email: string; note: string;
  source: "account" | "public"; status: typeof deletionStatuses[number];
  identity_verified: boolean; review_note: string; created_at: Date; updated_at: Date;
};

export function deletionRecord(row: DeletionRow) {
  return {
    id: row.id, memberId: row.member_id, email: row.email, note: row.note,
    source: row.source, status: row.status, identityVerified: row.identity_verified,
    reviewNote: row.review_note, createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
  };
}

export class DeletionRequestError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

// The caller supplies a dedicated connection. The global transaction lock makes
// anonymous queue limits durable across processes and sleeping Autoscale instances.
export async function submitDeletionRequest(
  client: PoolClient,
  input: { email: string; note?: string },
  memberId: string | null,
) {
  const email = input.email.trim().toLowerCase();
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(hashtext('account-deletion-request-queue'))");
    const duplicate = await client.query(
      `SELECT id FROM account_deletion_requests
       WHERE status IN ('received','in_review') AND
       (($1::text IS NOT NULL AND member_id=$1) OR
        ($1::text IS NULL AND member_id IS NULL AND email=$2))
       LIMIT 1`, [memberId, email],
    );
    if (!duplicate.rows.length) {
      const { rows: [limits] } = await client.query(
        `SELECT count(*)::int AS total,
         count(*) FILTER (WHERE email=$1)::int AS for_email
         FROM account_deletion_requests WHERE created_at > now()-interval '24 hours'`, [email],
      );
      if (limits.total >= 500) throw new DeletionRequestError(429, "The request service is busy. Please try again later.");
      if (!memberId && limits.for_email >= 5) {
        throw new DeletionRequestError(429, "Too many recent requests for this contact address. Please try again tomorrow.");
      }
      // No account lookup: a public claim never verifies identity or affects an
      // account. Public submissions cannot block a signed-in member's own request.
      await client.query(
        `INSERT INTO account_deletion_requests
         (id, member_id, email, note, source, identity_verified)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [randomUUID(), memberId, email, input.note?.trim() ?? "",
          memberId ? "account" : "public", Boolean(memberId)],
      );
    }
    await client.query("COMMIT");
    return deletionReceipt;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

export type DeletionReview = {
  status: typeof deletionStatuses[number]; identityVerified: boolean;
  reviewNote: string; expectedUpdatedAt: string; fulfillmentConfirmed: boolean;
};

export async function reviewDeletionRequest(
  client: PoolClient, id: string, reviewerId: string, input: DeletionReview,
) {
  const note = input.reviewNote.trim();
  if (!note || !Number.isFinite(Date.parse(input.expectedUpdatedAt))) {
    throw new DeletionRequestError(400, "Provide a review note and a valid request revision.");
  }
  if (input.status === "completed" &&
    (!input.identityVerified || !input.fulfillmentConfirmed || note.length < 20)) {
    throw new DeletionRequestError(400, "Verify ownership, confirm manual fulfillment, and describe the completed deletion and any required retention before marking complete.");
  }
  await client.query("BEGIN");
  try {
    const { rows: [previous] } = await client.query<DeletionRow>(
      "SELECT * FROM account_deletion_requests WHERE id=$1 FOR UPDATE", [id],
    );
    if (!previous) throw new DeletionRequestError(404, "Request not found.");
    if (previous.updated_at.toISOString() !== new Date(input.expectedUpdatedAt).toISOString()) {
      throw new DeletionRequestError(409, "This request was updated. Reload it before reviewing.");
    }
    if (previous.status === "completed") {
      throw new DeletionRequestError(409, "A completed request cannot be changed.");
    }
    const { rows: [updated] } = await client.query<DeletionRow>(
      `UPDATE account_deletion_requests SET status=$2,identity_verified=$3,
       review_note=$4,reviewed_by=$5,
       updated_at=GREATEST(date_trunc('milliseconds',clock_timestamp()),updated_at+interval '1 millisecond')
       WHERE id=$1 RETURNING *`,
      [id, input.status, input.identityVerified, note, reviewerId],
    );
    await client.query("COMMIT");
    return deletionRecord(updated);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

import { createHash } from "node:crypto";
import { pool, type PoolClient } from "@workspace/db";
import {
  TERMS_VERSION, ARBITRATION_VERSION, TERMS_SNAPSHOT, validMembershipTerms, type MembershipTermsInput,
} from "@workspace/api-zod/membership-terms";

export const termsSha256 = createHash("sha256").update(TERMS_SNAPSHOT).digest("hex");
export class TermsAgreementError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export async function recordTermsAcceptance(client: PoolClient, memberId: string, input: MembershipTermsInput) {
  if (!validMembershipTerms(input)) {
    throw new TermsAgreementError("Please agree to the Terms & Conditions, including the Binding Arbitration Agreement and Class-Action Waiver.");
  }
  await client.query(`INSERT INTO member_terms_acceptances
    (member_id,terms_version,terms_snapshot,terms_sha256,signature,arbitration_version)
    VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(member_id,terms_version) DO NOTHING`,
  [memberId, TERMS_VERSION, TERMS_SNAPSHOT, termsSha256, input.tradingPolicySignature!.trim(), ARBITRATION_VERSION]);
}

type QueryClient = Pick<PoolClient, "query">;
export async function readTermsStatus(client: QueryClient, memberId: string) {
  const { rows: [current] } = await client.query(`SELECT accepted_at,signature,arbitration_version FROM member_terms_acceptances
    WHERE member_id=$1 AND terms_version=$2 AND terms_sha256=$3 AND arbitration_version=$4`,
  [memberId, TERMS_VERSION, termsSha256, ARBITRATION_VERSION]);
  const { rows: [history] } = await client.query(`SELECT min(accepted_at) AS first_accepted,
    min(arbitration_opted_out_at) AS opted_out FROM member_terms_acceptances WHERE member_id=$1`, [memberId]);
  const first = history?.first_accepted;
  return {
    accepted: !!current, version: TERMS_VERSION,
    arbitrationVersion: current?.arbitration_version ?? null,
    acceptedAt: current?.accepted_at?.toISOString() ?? null,
    signature: current?.signature ?? null,
    arbitrationOptedOutAt: history?.opted_out?.toISOString() ?? null,
    arbitrationOptOutDeadline: first ? new Date(new Date(first).getTime() + 30 * 86400000).toISOString() : null,
  };
}

export async function hasAcceptedCurrentTerms(memberId: string) {
  const result = await pool.query(`SELECT 1 FROM member_terms_acceptances
    WHERE member_id=$1 AND terms_version=$2 AND terms_sha256=$3 AND arbitration_version=$4`,
  [memberId, TERMS_VERSION, termsSha256, ARBITRATION_VERSION]);
  return !!result.rowCount;
}

export async function recordArbitrationOptOut(client: PoolClient, memberId: string) {
  // Serialize acceptance and opt-out requests from the same member, not all members.
  await client.query("SELECT id FROM collector_profiles WHERE id=$1 FOR UPDATE", [memberId]);
  const result = await client.query(`UPDATE member_terms_acceptances SET
    arbitration_opted_out_at=statement_timestamp(),
    arbitration_optout_notice='I elect to opt out of the Arbitration Agreement and Class Action Waiver. Account: ' || $1 ||
      '; account email: ' || (SELECT email FROM collector_profiles WHERE id=$1)
    WHERE member_id=$1 AND terms_version=$2 AND arbitration_opted_out_at IS NULL
      AND statement_timestamp() <= (SELECT min(accepted_at) + interval '30 days'
        FROM member_terms_acceptances WHERE member_id=$1)`, [memberId, TERMS_VERSION]);
  const status = await readTermsStatus(client, memberId);
  if (!result.rowCount && !status.arbitrationOptedOutAt) {
    throw new TermsAgreementError("An in-app opt-out is available for 30 days after first acceptance. Use the published legal contact for questions.", 409);
  }
  return status;
}

import { pool, type PoolClient } from "@workspace/db";
import { welcomeMessage } from "./welcomeContent";
import { createHash } from "node:crypto";
import { TRADING_POLICY_TEXT, TRADING_POLICY_VERSION } from "@workspace/api-zod/trading-policy";
import { validMembershipTerms, type MembershipTermsInput } from "@workspace/api-zod/membership-terms";
import { recordTermsAcceptance } from "./memberTerms";
import { ensureReferralCode, recordReferralAttribution } from "./referrals";

export class TradingAgreementRequired extends Error {}

export async function enrollmentLock(client: PoolClient) {
  await client.query("SELECT pg_advisory_xact_lock(735042501)");
  await client.query("INSERT INTO membership_enrollment(id,last_number) VALUES('collectors',0) ON CONFLICT DO NOTHING");
}

export async function assignExistingMembers(client: PoolClient) {
  await enrollmentLock(client);
  // One-time owner-approved sharing default. Never reset a later privacy choice.
  await client.query(`UPDATE collector_profiles SET share_collection=true,
    collection_visibility_initialized_at=statement_timestamp()
    WHERE collection_visibility_initialized_at IS NULL`);
  await client.query(`UPDATE membership_enrollment SET last_number=GREATEST(last_number,
    COALESCE((SELECT max(member_number) FROM collector_profiles),0)) WHERE id='collectors'`);
  const missing = await client.query("SELECT id FROM collector_profiles WHERE member_number IS NULL ORDER BY joined_at,id");
  for (const { id } of missing.rows) {
    const { rows: [counter] } = await client.query(
      "UPDATE membership_enrollment SET last_number=last_number+1 WHERE id='collectors' RETURNING last_number");
    await client.query("UPDATE collector_profiles SET member_number=$2 WHERE id=$1",
      [id, counter.last_number]);
  }
  const missingCodes = await client.query<{ id: string; name: string }>(
    `SELECT p.id,p.name FROM collector_profiles p
     LEFT JOIN referral_codes rc ON rc.member_id=p.id
     WHERE rc.member_id IS NULL ORDER BY p.joined_at,p.id`,
  );
  for (const { id, name } of missingCodes.rows) {
    await ensureReferralCode(client, id, name);
  }
}

export async function initializeCollectorProfileDefaults() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await assignExistingMembers(client);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

type ProfileInput = MembershipTermsInput & {
  id: string; name: string; phone: string; email: string;
  memberType?: "Collector" | "Admirer" | "Disney Shopper";
  shareCollection: boolean; showContact: boolean; releaseEmails: boolean;
  wishlistPrivate?: boolean;
  referralCode?: string;
};

export async function upsertProfileWithinEnrollment(client: PoolClient, input: ProfileInput) {
  await assignExistingMembers(client);
  const existing = await client.query("SELECT id FROM collector_profiles WHERE id=$1", [input.id]);
  if (!existing.rowCount && !validMembershipTerms(input)) {
    throw new TradingAgreementRequired("Please agree to the Terms & Conditions, including the Binding Arbitration Agreement and Class-Action Waiver.");
  }
  let memberNumber: number | null = null;
  if (!existing.rowCount) {
    const { rows: [counter] } = await client.query(
      "UPDATE membership_enrollment SET last_number=last_number+1 WHERE id='collectors' RETURNING last_number");
    memberNumber = counter.last_number;
  }
  await client.query(`INSERT INTO collector_profiles
    (id,name,phone,email,share_collection,show_contact,release_emails,group_confirmed,member_number,joined_at,wishlist_private,collection_visibility_initialized_at,member_type,founding_member,free_access_until)
    VALUES($1,$2,$3,$4,$5,$6,$7,true,$8,statement_timestamp(),COALESCE($9,false),statement_timestamp(),$10,false,NULL)
    ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,phone=EXCLUDED.phone,email=EXCLUDED.email,
      share_collection=EXCLUDED.share_collection,collection_visibility_initialized_at=statement_timestamp(),show_contact=EXCLUDED.show_contact,
      release_emails=EXCLUDED.release_emails,group_confirmed=true,
      wishlist_private=COALESCE($9,collector_profiles.wishlist_private),
      member_type=COALESCE($10,collector_profiles.member_type)`,
  [input.id,input.name,input.phone,input.email,input.shareCollection,input.showContact,input.releaseEmails,
     memberNumber,input.wishlistPrivate ?? null,input.memberType ?? null]);
  // Same transaction as successful profile creation/group confirmation.
  // Edits, sign-ins and existing-member backfills never enqueue a welcome.
  if (!existing.rowCount) {
    await recordTermsAcceptance(client, input.id, input);
    await client.query(`INSERT INTO member_policy_acceptances
      (member_id,policy_version,policy_text,policy_sha256,signature)
      VALUES($1,$2,$3,$4,$5)`, [input.id, TRADING_POLICY_VERSION, TRADING_POLICY_TEXT,
      createHash("sha256").update(TRADING_POLICY_TEXT).digest("hex"), input.tradingPolicySignature!.trim()]);
    await client.query(`INSERT INTO member_welcomes(member_id,message) VALUES($1,$2)
      ON CONFLICT(member_id) DO NOTHING`, [input.id, welcomeMessage(input.name)]);
    await client.query(`INSERT INTO member_signup_notifications(member_id) VALUES($1)
      ON CONFLICT(member_id) DO NOTHING`, [input.id]);
    await ensureReferralCode(client, input.id, input.name);
    await recordReferralAttribution(client, input.id, input.email, input.referralCode);
  }
}

export async function saveCollectorProfile(input: ProfileInput) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Do not increment the counter on an edit, a repeat request, or a retry.
    await upsertProfileWithinEnrollment(client,input);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}

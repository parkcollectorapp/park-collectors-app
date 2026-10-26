import { pool, type PoolClient } from "@workspace/db";
import { isFoundingNumber } from "./membershipPolicy";

// Both startup backfill and profile creation use this transaction-level lock.
export async function enrollmentLock(client: PoolClient) {
  await client.query("SELECT pg_advisory_xact_lock(735042501)");
  await client.query("INSERT INTO membership_enrollment(id,last_number) VALUES('collectors',0) ON CONFLICT DO NOTHING");
}

export async function assignExistingMembers(client: PoolClient) {
  await enrollmentLock(client);
  await client.query(`UPDATE membership_enrollment SET last_number=GREATEST(last_number,
    COALESCE((SELECT max(member_number) FROM collector_profiles),0)) WHERE id='collectors'`);
  const missing = await client.query("SELECT id FROM collector_profiles WHERE member_number IS NULL ORDER BY joined_at,id");
  for (const { id } of missing.rows) {
    const { rows: [counter] } = await client.query(
      "UPDATE membership_enrollment SET last_number=last_number+1 WHERE id='collectors' RETURNING last_number");
    await client.query("UPDATE collector_profiles SET member_number=$2,founding_member=$3 WHERE id=$1",
      [id, counter.last_number, isFoundingNumber(counter.last_number)]);
  }
}

export async function initializeMembership() {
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

type ProfileInput = {
  id: string; name: string; phone: string; email: string;
  shareCollection: boolean; showContact: boolean; releaseEmails: boolean;
};

export async function upsertProfileWithinEnrollment(client: PoolClient, input: ProfileInput) {
  await assignExistingMembers(client);
  const existing = await client.query("SELECT id FROM collector_profiles WHERE id=$1", [input.id]);
  let memberNumber: number | null = null;
  if (!existing.rowCount) {
    const { rows: [counter] } = await client.query(
      "UPDATE membership_enrollment SET last_number=last_number+1 WHERE id='collectors' RETURNING last_number");
    memberNumber = counter.last_number;
  }
  await client.query(`INSERT INTO collector_profiles
    (id,name,phone,email,share_collection,show_contact,release_emails,group_confirmed,member_number,founding_member,joined_at)
    VALUES($1,$2,$3,$4,$5,$6,$7,true,$8,$9,clock_timestamp())
    ON CONFLICT(id) DO UPDATE SET name=EXCLUDED.name,phone=EXCLUDED.phone,email=EXCLUDED.email,
      share_collection=EXCLUDED.share_collection,show_contact=EXCLUDED.show_contact,
      release_emails=EXCLUDED.release_emails,group_confirmed=true`,
  [input.id,input.name,input.phone,input.email,input.shareCollection,input.showContact,input.releaseEmails,
    memberNumber,memberNumber !== null && isFoundingNumber(memberNumber)]);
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

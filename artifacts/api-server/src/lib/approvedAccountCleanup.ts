import { pool, type PoolClient } from "@workspace/db";
import plans from "../data/approvedAccountCleanups.json";
import { collectionEmailHash } from "./ownerCollectionTransfer";

export type AccountCleanupPlan = typeof plans[number];

const quoteIdentifier = (value: string) => `"${value.replaceAll('"', '""')}"`;

/**
 * Owner-authorized removal of an obsolete profile, not generic deduplication.
 * Run in a transaction, after approved ownership transfers. Never delete
 * ownership, wishlist selections, private details, financial or chat records.
 * Preserve the obsolete profile's contributions/uploads under the kept owner.
 */
export async function cleanupApprovedAccount(
  client: PoolClient,
  plan: AccountCleanupPlan,
  ownerEmail = process.env.POPCORN_ADMIN_EMAIL ?? "",
) {
  const skip = (status: string) => ({ status, profilesDeleted: 0 });
  if (!/^[a-f0-9]{64}$/.test(plan.sourceEmailHash) ||
      !/^[a-f0-9]{64}$/.test(plan.ownerEmailHash) ||
      plan.sourceEmailHash === plan.ownerEmailHash ||
      !Number.isSafeInteger(plan.sourceMemberNumber) || plan.sourceMemberNumber < 1)
    throw new Error("Invalid approved account cleanup");
  if (!ownerEmail || collectionEmailHash(ownerEmail) !== plan.ownerEmailHash)
    return skip("owner-configuration-mismatch");

  await client.query("SET LOCAL lock_timeout = '30s'");
  await client.query("SELECT pg_advisory_xact_lock(72819406)");
  await client.query(`LOCK TABLE collector_profiles,bucket_states,
    bucket_contributions,contribution_uploads,member_activity_sessions,
    member_activity_weeks,member_feature_visits,member_app_feedback IN SHARE ROW EXCLUSIVE MODE`);
  const profiles = (await client.query(`SELECT id,email,member_number,group_confirmed,stripe_customer_id
    FROM collector_profiles
    WHERE encode(sha256(convert_to(lower(trim(email)), 'UTF8')), 'hex')=ANY($1::text[])
    FOR UPDATE`, [[plan.sourceEmailHash, plan.ownerEmailHash]])).rows;
  const sources = profiles.filter(p => collectionEmailHash(p.email) === plan.sourceEmailHash);
  const owners = profiles.filter(p => collectionEmailHash(p.email) === plan.ownerEmailHash);
  if (!sources.length) return skip("source-not-present");
  if (sources.length !== 1 || owners.length !== 1) return skip("owner-or-source-not-unique");
  const source = sources[0], owner = owners[0];
  if (source.id === owner.id || !owner.group_confirmed) return skip("owner-not-eligible");
  if (source.member_number !== plan.sourceMemberNumber) return skip("source-enrollment-mismatch");
  if (source.stripe_customer_id) return skip("source-has-stripe-customer");

  const protectedStates = (await client.query(`SELECT count(*)::int AS count
    FROM bucket_states WHERE member_id=$1 AND
    (owned OR wishlisted OR purchase_price IS NOT NULL OR
      nullif(trim(purchase_location),'') IS NOT NULL OR nullif(trim(memory),'') IS NOT NULL)`,
  [source.id])).rows[0].count;
  if (protectedStates) return skip("source-has-collection-data");

  // Inspect every actual foreign key, including future tables. Unexpected
  // dependent data must stop cleanup, not silently disappear through CASCADE.
  const references = (await client.query(`SELECT n.nspname AS schema_name,
      t.relname AS table_name,a.attname AS column_name
    FROM pg_constraint f
    JOIN pg_class t ON t.oid=f.conrelid
    JOIN pg_namespace n ON n.oid=t.relnamespace
    JOIN pg_attribute a ON a.attrelid=f.conrelid AND a.attnum=ANY(f.conkey)
    WHERE f.contype='f' AND f.confrelid='public.collector_profiles'::regclass
    ORDER BY n.nspname,t.relname,a.attname`)).rows;
  const allowed = new Set([
    "public.bucket_states.member_id",
    "public.bucket_contributions.member_id",
    "public.contribution_uploads.member_id",
  ]);
  for (const ref of references) {
    if (allowed.has(`${ref.schema_name}.${ref.table_name}.${ref.column_name}`)) continue;
    const exists = (await client.query(`SELECT 1 FROM
      ${quoteIdentifier(ref.schema_name)}.${quoteIdentifier(ref.table_name)}
      WHERE ${quoteIdentifier(ref.column_name)}=$1 LIMIT 1`, [source.id])).rowCount;
    if (exists) return skip("source-has-other-member-data");
  }

  const contributions = await client.query(
    "UPDATE bucket_contributions SET member_id=$1 WHERE member_id=$2", [owner.id, source.id]);
  const uploads = await client.query(
    "UPDATE contribution_uploads SET member_id=$1 WHERE member_id=$2", [owner.id, source.id]);
  const states = await client.query("DELETE FROM bucket_states WHERE member_id=$1", [source.id]);
  await client.query("DELETE FROM member_feature_visits WHERE member_id=$1", [source.id]);
  await client.query("DELETE FROM member_app_feedback WHERE member_id=$1", [source.id]);
  await client.query("DELETE FROM member_activity_weeks WHERE member_id=$1", [source.id]);
  await client.query("DELETE FROM member_activity_sessions WHERE member_id=$1", [source.id]);
  const removed = await client.query("DELETE FROM collector_profiles WHERE id=$1 RETURNING id", [source.id]);
  return {
    status: "removed", profilesDeleted: removed.rowCount ?? 0,
    emptyCollectionStatesDeleted: states.rowCount ?? 0,
    contributionsPreserved: contributions.rowCount ?? 0,
    uploadRecordsPreserved: uploads.rowCount ?? 0,
  };
}

export async function applyApprovedAccountCleanups() {
  const results = [];
  for (const plan of plans) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await cleanupApprovedAccount(client, plan);
      await client.query("COMMIT");
      results.push(result);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
  return results;
}

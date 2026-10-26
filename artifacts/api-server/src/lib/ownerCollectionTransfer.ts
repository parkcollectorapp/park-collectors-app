import { createHash } from "node:crypto";
import { pool, type PoolClient } from "@workspace/db";
import transfers from "../data/approvedCollectionTransfers.json";
import { mergeCollectorStates } from "./catalogStartupSync";

type ApprovedTransfer = typeof transfers[number];

export function collectionEmailHash(email: string) {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex");
}

/**
 * Explicit owner-approved ownership transfer, not a general account merge.
 * Call within a transaction. No accounts, subscriptions, orders or credentials
 * are deleted or remapped. Source notes remain intact even after ownership moves.
 */
export async function transferOwnerCollection(
  client: PoolClient,
  plan: ApprovedTransfer,
  ownerEmail = process.env.POPCORN_ADMIN_EMAIL ?? "",
) {
  const none = (status: string) => ({ status, moved: 0, added: 0, duplicates: 0 });
  if (!/^[a-f0-9]{64}$/.test(plan.sourceEmailHash) ||
      !/^[a-f0-9]{64}$/.test(plan.ownerEmailHash) ||
      !Number.isFinite(Date.parse(plan.approvedBefore)) ||
      plan.sourceEmailHash === plan.ownerEmailHash)
    throw new Error("Invalid approved collection transfer");
  // No role grants: the destination must ALREADY be the configured owner.
  if (!ownerEmail || collectionEmailHash(ownerEmail) !== plan.ownerEmailHash)
    return none("owner-configuration-mismatch");
  await client.query("SET LOCAL lock_timeout = '30s'");
  await client.query("SELECT pg_advisory_xact_lock(72819406)");
  await client.query("LOCK TABLE collector_profiles,bucket_states IN SHARE ROW EXCLUSIVE MODE");
  const profiles = (await client.query(`SELECT id,email,group_confirmed
    FROM collector_profiles
    WHERE encode(sha256(convert_to(lower(trim(email)), 'UTF8')), 'hex')=ANY($1::text[])
    FOR UPDATE`, [[plan.sourceEmailHash, plan.ownerEmailHash]])).rows;
  const sources = profiles.filter(row => collectionEmailHash(row.email) === plan.sourceEmailHash);
  const targets = profiles.filter(row => collectionEmailHash(row.email) === plan.ownerEmailHash);
  if (!sources.length) return none("source-not-present");
  if (sources.length !== 1 || targets.length !== 1)
    throw new Error("Collection transfer requires one source and one owner profile");
  const source = sources[0], target = targets[0];
  if (!source.group_confirmed || !target.group_confirmed)
    throw new Error("Collection transfer cannot bypass Facebook-group confirmation");
  const rows = (await client.query(`SELECT * FROM bucket_states
    WHERE member_id=ANY($1::text[]) FOR UPDATE`, [[source.id, target.id]])).rows;
  const original = rows.filter(row => row.member_id === source.id && row.owned &&
    new Date(row.updated_at).getTime() <= Date.parse(plan.approvedBefore));
  const destination = new Map(rows.filter(row => row.member_id === target.id)
    .map(row => [row.bucket_id, row]));
  let added = 0;
  for (const row of original) {
    const existing = destination.get(row.bucket_id);
    if (!existing?.owned) added++;
    // Only ownership is requested. Do not transfer the old account's wishlist.
    const merged = mergeCollectorStates([
      ...(existing ? [existing] : []), { ...row, wishlisted: false },
    ]);
    await client.query(`INSERT INTO bucket_states
      (member_id,bucket_id,owned,wishlisted,purchase_price,purchase_location,memory,updated_at)
      VALUES ($1,$2,true,$3,$4,$5,$6,now())
      ON CONFLICT (member_id,bucket_id) DO UPDATE SET
      owned=true,wishlisted=EXCLUDED.wishlisted,purchase_price=EXCLUDED.purchase_price,
      purchase_location=EXCLUDED.purchase_location,memory=EXCLUDED.memory,updated_at=EXCLUDED.updated_at`,
    [target.id, row.bucket_id, merged.wishlisted, merged.purchasePrice,
      merged.purchaseLocation, merged.memory]);
    await client.query(`UPDATE bucket_states SET owned=false,updated_at=now()
      WHERE member_id=$1 AND bucket_id=$2`, [source.id, row.bucket_id]);
  }
  const totals = (await client.query(`SELECT
    count(*) FILTER (WHERE member_id=$1 AND owned)::int AS owner_owned,
    count(*) FILTER (WHERE member_id=$2 AND owned)::int AS source_owned
    FROM bucket_states WHERE member_id=ANY($3::text[])`,
  [target.id, source.id, [target.id, source.id]])).rows[0];
  // Clearing source ownership + the approval cutoff makes restarts safe:
  // a later edit on either account is never replayed from this snapshot.
  return { status: original.length ? "transferred" : "nothing-to-transfer",
    moved: original.length, added, duplicates: original.length - added,
    ownerOwned: totals.owner_owned, sourceOwned: totals.source_owned };
}

export async function applyApprovedCollectionTransfers() {
  const results = [];
  for (const plan of transfers) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await transferOwnerCollection(client, plan);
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

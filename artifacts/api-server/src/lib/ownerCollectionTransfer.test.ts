import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { collectionEmailHash, transferOwnerCollection } from "./ownerCollectionTransfer";

test("owner transfer moves 75 selections into 4 as 78, preserving all real profiles", async () => {
  const client = await pool.connect();
  const source = `source-${randomUUID()}`, owner = `owner-${randomUUID()}`;
  const sourceEmail = `${source}@example.invalid`, ownerEmail = `${owner}@example.invalid`;
  try {
    await client.query("BEGIN");
    const realProfiles = (await client.query("SELECT to_jsonb(p) AS data FROM collector_profiles p ORDER BY id")).rows;
    const realStates = (await client.query("SELECT to_jsonb(s) AS data FROM bucket_states s ORDER BY member_id,bucket_id")).rows;
    await client.query(`INSERT INTO collector_profiles
      (id,name,email,phone,group_confirmed,founding_member)
      VALUES ($1,'Isolated source',$2,'',true,true),($3,'Isolated owner',$4,'',true,true)`,
    [source, sourceEmail, owner, ownerEmail]);
    const buckets = (await client.query("SELECT id FROM buckets ORDER BY id LIMIT 79")).rows.map(row => row.id);
    assert.equal(buckets.length, 79);
    for (const id of buckets.slice(0, 75))
      await client.query(`INSERT INTO bucket_states (member_id,bucket_id,owned,updated_at)
        VALUES ($1,$2,true,now()-interval '2 days')`, [source, id]);
    for (const id of [buckets[0], ...buckets.slice(75, 78)])
      await client.query(`INSERT INTO bucket_states (member_id,bucket_id,owned)
        VALUES ($1,$2,true)`, [owner, id]);
    await client.query(`UPDATE bucket_states SET purchase_price=20,purchase_location='Original park',
      memory='Source memory',wishlisted=true WHERE member_id=$1 AND bucket_id=$2`, [source, buckets[0]]);
    await client.query(`UPDATE bucket_states SET purchase_price=25,purchase_location='Other park',
      memory='Owner memory',wishlisted=true WHERE member_id=$1 AND bucket_id=$2`, [owner, buckets[0]]);
    const plan = { sourceEmailHash: collectionEmailHash(sourceEmail),
      ownerEmailHash: collectionEmailHash(ownerEmail), approvedBefore: new Date().toISOString() };
    assert.equal((await transferOwnerCollection(client, plan, "not-owner@example.invalid")).status,
      "owner-configuration-mismatch");
    const result = await transferOwnerCollection(client, plan, ownerEmail);
    assert.deepEqual(result, { status: "transferred", moved: 75, added: 74, duplicates: 1, ownerOwned: 78, sourceOwned: 0 });
    const preserved = (await client.query("SELECT * FROM bucket_states WHERE member_id=$1 AND bucket_id=$2", [owner, buckets[0]])).rows[0];
    assert.equal(preserved.wishlisted, true);
    for (const text of ["Source memory", "Owner memory", "20.00", "25.00", "Original park", "Other park"])
      assert.ok(preserved.memory.includes(text), text);
    const sourceOriginal = (await client.query("SELECT * FROM bucket_states WHERE member_id=$1 AND bucket_id=$2", [source, buckets[0]])).rows[0];
    assert.equal(sourceOriginal.owned, false); assert.equal(sourceOriginal.wishlisted, true);
    assert.equal(sourceOriginal.memory, "Source memory");
    const stateSnapshot = (await client.query("SELECT to_jsonb(s) AS data FROM bucket_states s ORDER BY member_id,bucket_id")).rows;
    assert.equal((await transferOwnerCollection(client, plan, ownerEmail)).moved, 0);
    assert.deepEqual((await client.query("SELECT to_jsonb(s) AS data FROM bucket_states s ORDER BY member_id,bucket_id")).rows, stateSnapshot);
    // A later source-account selection must not be swept into this old approval.
    await client.query(`INSERT INTO bucket_states (member_id,bucket_id,owned,updated_at)
      VALUES ($1,$2,true,now()+interval '1 day')`, [source, buckets[78]]);
    assert.equal((await transferOwnerCollection(client, plan, ownerEmail)).moved, 0);
    assert.equal((await client.query("SELECT bucket_id FROM bucket_states WHERE member_id=$1 AND bucket_id=$2", [owner, buckets[78]])).rowCount, 0);
    assert.deepEqual((await client.query("SELECT to_jsonb(p) AS data FROM collector_profiles p WHERE id<>ALL($1::text[]) ORDER BY id", [[source, owner]])).rows, realProfiles);
    assert.deepEqual((await client.query("SELECT to_jsonb(s) AS data FROM bucket_states s WHERE member_id<>ALL($1::text[]) ORDER BY member_id,bucket_id", [[source, owner]])).rows, realStates);
  } finally {
    await client.query("ROLLBACK"); client.release();
  }
});

test("missing source in draft is a no-op; invalid approval or group gate fails safely", async () => {
  const client = await pool.connect();
  const id = randomUUID(), source = `missing-source-${id}`, owner = `missing-owner-${id}`;
  const ownerEmail = `${owner}@example.invalid`;
  const plan = { sourceEmailHash: collectionEmailHash(`${source}@example.invalid`),
    ownerEmailHash: collectionEmailHash(ownerEmail), approvedBefore: new Date().toISOString() };
  try {
    await client.query("BEGIN");
    assert.equal((await transferOwnerCollection(client, plan, ownerEmail)).status, "source-not-present");
    await assert.rejects(transferOwnerCollection(client, {...plan, approvedBefore: "bad"}, ownerEmail), /Invalid approved/);
    await client.query(`INSERT INTO collector_profiles (id,name,email,phone,group_confirmed)
      VALUES ($1,'Source',$2,'',true),($3,'Owner',$4,'',false)`,
    [source, `${source}@example.invalid`, owner, ownerEmail]);
    await assert.rejects(transferOwnerCollection(client, plan, ownerEmail), /Facebook-group/);
  } finally {
    await client.query("ROLLBACK"); client.release();
  }
});

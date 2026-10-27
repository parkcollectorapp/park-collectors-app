import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { cleanupApprovedAccount } from "./approvedAccountCleanup";
import { collectionEmailHash } from "./ownerCollectionTransfer";

test("approved duplicate cleanup is guarded, lossless for the owner, and repeatable", async () => {
  const client = await pool.connect();
  const source = `cleanup-source-${randomUUID()}`, owner = `cleanup-owner-${randomUUID()}`;
  const sourceEmail = `${source}@example.invalid`, ownerEmail = `${owner}@example.invalid`;
  try {
    await client.query("BEGIN");
    const profilesBefore = (await client.query("SELECT to_jsonb(p) AS data FROM collector_profiles p ORDER BY id")).rows;
    const statesBefore = (await client.query("SELECT to_jsonb(s) AS data FROM bucket_states s ORDER BY member_id,bucket_id")).rows;
    const enrollmentBefore = (await client.query("SELECT * FROM membership_enrollment ORDER BY id")).rows;
    const number = (await client.query("SELECT coalesce(max(member_number),0)+100000 AS n FROM collector_profiles")).rows[0].n;
    await client.query(`INSERT INTO collector_profiles (id,name,email,phone,group_confirmed,member_number)
      VALUES ($1,'Cleanup source',$2,'',true,$3),($4,'Kept owner',$5,'',true,$6)`,
    [source, sourceEmail, number, owner, ownerEmail, number + 1]);
    const bucket = (await client.query("SELECT id FROM buckets ORDER BY id LIMIT 1")).rows[0].id;
    await client.query(`INSERT INTO bucket_states (member_id,bucket_id,owned,wishlisted,memory)
      VALUES ($1,$3,false,false,NULL),($2,$3,true,true,'Keep this memory')`, [source, owner, bucket]);
    const keptProfile = (await client.query("SELECT to_jsonb(p) AS data FROM collector_profiles p WHERE id=$1", [owner])).rows;
    const keptStates = (await client.query("SELECT to_jsonb(s) AS data FROM bucket_states s WHERE member_id=$1", [owner])).rows;
    const plan = {
      sourceEmailHash: collectionEmailHash(sourceEmail),
      ownerEmailHash: collectionEmailHash(ownerEmail), sourceMemberNumber: number,
    };
    assert.equal((await cleanupApprovedAccount(client, plan, "wrong@example.invalid")).status, "owner-configuration-mismatch");
    assert.equal((await cleanupApprovedAccount(client, { ...plan, sourceMemberNumber: number + 2 }, ownerEmail)).status, "source-enrollment-mismatch");
    for (const assignment of ["owned=true", "wishlisted=true", "purchase_price=10", "memory='Preserve me'", "purchase_location='Park'"]) {
      await client.query(`UPDATE bucket_states SET ${assignment} WHERE member_id=$1`, [source]);
      assert.equal((await cleanupApprovedAccount(client, plan, ownerEmail)).status, "source-has-collection-data");
      await client.query(`UPDATE bucket_states SET owned=false,wishlisted=false,
        purchase_price=NULL,memory=NULL,purchase_location=NULL WHERE member_id=$1`, [source]);
    }
    await client.query("UPDATE collector_profiles SET stripe_customer_id='cus_isolated_cleanup_test' WHERE id=$1", [source]);
    assert.equal((await cleanupApprovedAccount(client, plan, ownerEmail)).status, "source-has-stripe-customer");
    await client.query("UPDATE collector_profiles SET stripe_customer_id=NULL WHERE id=$1", [source]);
    await client.query("INSERT INTO member_blocks (blocker_id,blocked_id) VALUES ($1,$2)", [source, owner]);
    assert.equal((await cleanupApprovedAccount(client, plan, ownerEmail)).status, "source-has-other-member-data");
    await client.query("DELETE FROM member_blocks WHERE blocker_id=$1", [source]);
    const contribution = (await client.query(`INSERT INTO bucket_contributions
      (bucket_id,member_id,information) VALUES ($1,$2,'Preserved contribution') RETURNING id`, [bucket, source])).rows[0].id;
    const upload = randomUUID();
    await client.query(`INSERT INTO contribution_uploads (id,member_id,object_path,content_type,size)
      VALUES ($1,$2,'/isolated-test/no-object-created','image/jpeg',1)`, [upload, source]);
    assert.deepEqual(await cleanupApprovedAccount(client, plan, ownerEmail), {
      status: "removed", profilesDeleted: 1, emptyCollectionStatesDeleted: 1,
      contributionsPreserved: 1, uploadRecordsPreserved: 1,
    });
    assert.equal((await client.query("SELECT member_id FROM bucket_contributions WHERE id=$1", [contribution])).rows[0].member_id, owner);
    assert.equal((await client.query("SELECT member_id FROM contribution_uploads WHERE id=$1", [upload])).rows[0].member_id, owner);
    assert.deepEqual((await client.query("SELECT to_jsonb(p) AS data FROM collector_profiles p WHERE id=$1", [owner])).rows, keptProfile);
    assert.deepEqual((await client.query("SELECT to_jsonb(s) AS data FROM bucket_states s WHERE member_id=$1", [owner])).rows, keptStates);
    assert.equal((await cleanupApprovedAccount(client, plan, ownerEmail)).status, "source-not-present");
    assert.deepEqual((await client.query("SELECT * FROM membership_enrollment ORDER BY id")).rows, enrollmentBefore);
    await client.query("ROLLBACK");
    assert.deepEqual((await client.query("SELECT to_jsonb(p) AS data FROM collector_profiles p ORDER BY id")).rows, profilesBefore);
    assert.deepEqual((await client.query("SELECT to_jsonb(s) AS data FROM bucket_states s ORDER BY member_id,bucket_id")).rows, statesBefore);
  } finally {
    await client.query("ROLLBACK");
    client.release();
    await pool.end();
  }
});

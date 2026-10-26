import assert from "node:assert/strict";
import { test, after } from "node:test";
import { pool } from "@workspace/db";
import { assignExistingMembers, upsertProfileWithinEnrollment } from "./membershipEnrollment";
import { foundingSpotsLeft, membershipState } from "./membershipPolicy";

after(async () => pool.end());
test("draft database: 49th and 50th founding, 51st pending; edits/restarts never reassign",async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Session-local tables: no real members or founding spots are consumed.
    await client.query("CREATE TEMP TABLE collector_profiles (LIKE public.collector_profiles INCLUDING ALL) ON COMMIT DROP");
    await client.query("CREATE TEMP TABLE membership_enrollment (LIKE public.membership_enrollment INCLUDING ALL) ON COMMIT DROP");
    await client.query(`INSERT INTO collector_profiles(id,name,email,phone,joined_at)
      SELECT 'fixture-'||n,'Fixture','fixture-'||n||'@example.invalid','test-phone',
        timestamptz '2020-01-01'+ n*interval '1 second' FROM generate_series(1,48) n ORDER BY n DESC`);
    await assignExistingMembers(client);
    assert.equal((await client.query("SELECT member_number FROM collector_profiles WHERE id='fixture-1'")).rows[0].member_number,1);
    for (const n of [49,50,51]) {
      await upsertProfileWithinEnrollment(client,{
        id:`fixture-${n}`,name:"Fixture",email:`fixture-${n}@example.invalid`,phone:"test-phone",
        shareCollection:false,showContact:false,releaseEmails:true,
      });
      const {rows:[profile]} = await client.query("SELECT member_number,founding_member FROM collector_profiles WHERE id=$1",[`fixture-${n}`]);
      assert.equal(profile.member_number,n);
      assert.equal(profile.founding_member,n<=50);
      assert.equal(membershipState(profile.founding_member),n<=50?"founding":"pending_subscription");
      const spots = foundingSpotsLeft(n);
      assert.equal(spots,n===49?1:0);
      console.log(`Member ${n}: ${membershipState(profile.founding_member)}; spots left ${spots}`);
    }
    await upsertProfileWithinEnrollment(client,{
      id:"fixture-50",name:"Edited",email:"fixture-50@example.invalid",phone:"test-phone",
      shareCollection:true,showContact:false,releaseEmails:false,
    });
    await assignExistingMembers(client);
    assert.equal((await client.query("SELECT last_number FROM membership_enrollment")).rows[0].last_number,51);
    assert.equal((await client.query("SELECT founding_member FROM collector_profiles WHERE id='fixture-50'")).rows[0].founding_member,true);
    await client.query("DELETE FROM collector_profiles WHERE id='fixture-10'");
    await assignExistingMembers(client);
    assert.equal((await client.query("SELECT last_number FROM membership_enrollment")).rows[0].last_number,51);
  } finally { await client.query("ROLLBACK");client.release(); }
});

test("active payment grants access; failed/lapsed/canceled states pause and never affect founders",() => {
  assert.equal(membershipState(false,"active"),"active");
  for (const status of ["past_due","canceled","unpaid","paused","incomplete","incomplete_expired","trialing"]) {
    assert.equal(membershipState(false,status),"paused");
    assert.equal(membershipState(true,status),"founding");
  }
  assert.equal(membershipState(false,null),"pending_subscription");
});

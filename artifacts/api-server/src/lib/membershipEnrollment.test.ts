import assert from "node:assert/strict";
import { test, after } from "node:test";
import { pool } from "@workspace/db";
import { assignExistingMembers, upsertProfileWithinEnrollment } from "./membershipEnrollment";
import { freeYearSpotsLeft, membershipState } from "./membershipPolicy";
import { TERMS_VERSION as TRADING_POLICY_VERSION, TERMS_DOCUMENTS } from "@workspace/api-zod/membership-terms";

after(async () => pool.end());
test("49th/50th get 12 months, 51st pending; conversion and edits preserve original dates",async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Session-local tables: no real members or free-year spots are consumed.
    await client.query("CREATE TEMP TABLE collector_profiles (LIKE public.collector_profiles INCLUDING ALL) ON COMMIT DROP");
    await client.query("CREATE TEMP TABLE membership_enrollment (LIKE public.membership_enrollment INCLUDING ALL) ON COMMIT DROP");
    await client.query("CREATE TEMP TABLE member_welcomes (LIKE public.member_welcomes INCLUDING ALL) ON COMMIT DROP");
    await client.query("CREATE TEMP TABLE member_signup_notifications (LIKE public.member_signup_notifications INCLUDING ALL) ON COMMIT DROP");
    await client.query("CREATE TEMP TABLE member_policy_acceptances (LIKE public.member_policy_acceptances INCLUDING ALL) ON COMMIT DROP");
    await client.query("CREATE TEMP TABLE member_terms_acceptances (LIKE public.member_terms_acceptances INCLUDING ALL) ON COMMIT DROP");
    await client.query(`INSERT INTO collector_profiles(id,name,email,phone,joined_at)
      SELECT 'fixture-'||n,'Fixture','fixture-'||n||'@example.invalid','test-phone',
        timestamptz '2020-01-01'+ n*interval '1 second' FROM generate_series(1,48) n ORDER BY n DESC`);
    await client.query("UPDATE collector_profiles SET share_collection=false");
    await assignExistingMembers(client);
    assert.equal((await client.query("SELECT count(*)::int AS n FROM collector_profiles WHERE share_collection=true")).rows[0].n,48,
      "existing members switch to shared once");
    assert.equal((await client.query("SELECT member_number FROM collector_profiles WHERE id='fixture-1'")).rows[0].member_number,1);
    const {rows:[original]} = await client.query(`SELECT free_access_until,
      free_access_until = joined_at + interval '12 months' AS correct
      FROM collector_profiles WHERE id='fixture-1'`);
    assert.equal(original.correct,true);
    assert.equal(membershipState(original.free_access_until),"pending_subscription","original 2020 enrollment has already expired");
    for (const n of [49,50,51]) {
      await upsertProfileWithinEnrollment(client,{
        id:`fixture-${n}`,name:"Fixture",email:`fixture-${n}@example.invalid`,phone:"test-phone",
        shareCollection:false,showContact:false,releaseEmails:true,
        tradingPolicyAccepted:true,tradingPolicyVersion:TRADING_POLICY_VERSION,tradingPolicySignature:"Fixture Member",
        acceptedPolicyIds: TERMS_DOCUMENTS.map(doc => doc.id),
      });
      const {rows:[profile]} = await client.query(`SELECT member_number,free_access_until,wishlist_private,
        free_access_until = joined_at + interval '12 months' AS correct
        FROM collector_profiles WHERE id=$1`,[`fixture-${n}`]);
      assert.equal(profile.wishlist_private, false);
      assert.equal(profile.member_number,n);
      assert.equal(profile.free_access_until !== null,n<=50);
      if(n<=50) assert.equal(profile.correct,true);
      assert.equal(membershipState(profile.free_access_until),n<=50?"free_year":"pending_subscription");
      const spots = freeYearSpotsLeft(n);
      assert.equal(spots,n===49?1:0);
      console.log(`Member ${n}: ${membershipState(profile.free_access_until)}; spots left ${spots}`);
    }
    await upsertProfileWithinEnrollment(client,{
      id:"fixture-50",name:"Edited",email:"fixture-50@example.invalid",phone:"test-phone",
      shareCollection:true,showContact:false,releaseEmails:false,wishlistPrivate:true,
    });
    await upsertProfileWithinEnrollment(client,{
      id:"fixture-50",name:"Edited again",email:"fixture-50@example.invalid",phone:"test-phone",
      shareCollection:false,showContact:false,releaseEmails:false,
    });
    assert.equal((await client.query("SELECT wishlist_private FROM collector_profiles WHERE id='fixture-50'")).rows[0].wishlist_private,true,
      "saving other preferences without a wishlist setting must preserve its privacy");
    await assignExistingMembers(client);
    const { rows: [privateMember] } = await client.query("SELECT share_collection FROM collector_profiles WHERE id='fixture-50'");
    assert.equal(privateMember.share_collection, false, "a saved privacy choice survives another initialization");
    assert.equal((await client.query("SELECT last_number FROM membership_enrollment")).rows[0].last_number,51);
    assert.equal((await client.query("SELECT free_access_until = joined_at + interval '12 months' AS correct FROM collector_profiles WHERE id='fixture-50'")).rows[0].correct,true);
    assert.deepEqual((await client.query("SELECT free_access_until FROM collector_profiles WHERE id='fixture-1'")).rows[0].free_access_until,original.free_access_until);
    await client.query("DELETE FROM collector_profiles WHERE id='fixture-10'");
    await assignExistingMembers(client);
    assert.equal((await client.query("SELECT last_number FROM membership_enrollment")).rows[0].last_number,51);
  } finally { await client.query("ROLLBACK");client.release(); }
});

test("free year expires at its exact boundary; active or trialing Stripe membership resumes access",() => {
  const end = "2027-03-01T12:00:00.000Z";
  const before = new Date("2027-03-01T11:59:59.999Z");
  const at = new Date(end);
  assert.equal(membershipState(end,null,before),"free_year");
  assert.equal(membershipState(end,null,at),"pending_subscription");
  assert.equal(membershipState(end,"active",at),"active");
  assert.equal(membershipState(null,"active"),"active");
  assert.equal(membershipState(null,"trialing"),"active");
  for (const status of ["past_due","canceled","unpaid","paused","incomplete","incomplete_expired"]) {
    assert.equal(membershipState(null,status),"paused");
    assert.equal(membershipState(end,status,before),"free_year");
    assert.equal(membershipState(end,status,at),"paused");
  }
  assert.equal(membershipState(null,null),"pending_subscription");
});

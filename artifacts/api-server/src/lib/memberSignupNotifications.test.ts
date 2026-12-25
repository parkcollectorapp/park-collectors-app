import assert from "node:assert/strict";
import { after, test } from "node:test";
import { pool } from "@workspace/db";
import { assignExistingMembers, upsertProfileWithinEnrollment } from "./membershipEnrollment";
import { processSignupNotifications } from "./memberSignupNotifications";
import { SaveMyProfileBody } from "@workspace/api-zod";
import { TERMS_VERSION as TRADING_POLICY_VERSION, TERMS_DOCUMENTS } from "@workspace/api-zod/membership-terms";

after(async () => pool.end());
test("member types persist and only new completed profiles notify the owner, once, with retries", async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const table of ["collector_profiles", "membership_enrollment", "referral_codes", "member_welcomes", "member_signup_notifications", "member_policy_acceptances", "member_terms_acceptances"]) {
      await client.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING ALL) ON COMMIT DROP`);
    }
    await client.query(`INSERT INTO collector_profiles(id,name,email,phone)
      VALUES('existing','Existing','existing@example.invalid','test-phone')`);
    await assignExistingMembers(client);
    assert.equal((await client.query("SELECT count(*)::int n FROM member_signup_notifications")).rows[0].n, 0);
    const base = { name: "New Member", phone: "test-phone", shareCollection: true, showContact: false, releaseEmails: false,
      tradingPolicyAccepted:true,tradingPolicyVersion:TRADING_POLICY_VERSION,tradingPolicySignature:"New Member",
      acceptedPolicyIds: TERMS_DOCUMENTS.map(doc => doc.id) };
    for (const memberType of ["Collector", "Admirer", "Disney Shopper"] as const) {
      const input = { ...base, id: memberType, email: `${memberType.replaceAll(" ", "")}@example.invalid`, memberType };
      await upsertProfileWithinEnrollment(client, input);
      await upsertProfileWithinEnrollment(client, { ...input, memberType: undefined, name: "Edited Member" });
      const { rows: [profile] } = await client.query("SELECT member_type FROM collector_profiles WHERE id=$1", [memberType]);
      assert.equal(profile.member_type, memberType);
    }
    await upsertProfileWithinEnrollment(client, { ...base, id: "existing", email: "existing@example.invalid", memberType: "Admirer" });
    assert.equal((await client.query("SELECT count(*)::int n FROM member_signup_notifications")).rows[0].n, 3,
      "edits never add owner notifications");
    const keys: string[] = [];
    await processSignupNotifications(client, async (message, key) => {
      assert.match(message.subject, /New member/);
      assert.match(message.text, /Member type: (Collector|Admirer|Reseller)/);
      keys.push(key);
    });
    await processSignupNotifications(client, async () => { assert.fail("already-sent alerts must not send again"); });
    assert.equal(new Set(keys).size, 3);
    await upsertProfileWithinEnrollment(client, { ...base, id: "retry", email: "retry@example.invalid", memberType: "Collector" });
    await processSignupNotifications(client, async () => { throw new Error("simulated outage"); });
    assert.equal((await client.query("SELECT status FROM member_signup_notifications WHERE member_id='retry'")).rows[0].status, "retry");
    await client.query("UPDATE member_signup_notifications SET next_attempt_at=now() WHERE member_id='retry'");
    await processSignupNotifications(client, async (_message, key) => { assert.equal(key, "owner-member-signup-retry"); });
    assert.equal((await client.query("SELECT status FROM member_signup_notifications WHERE member_id='retry'")).rows[0].status, "sent");
    assert.equal(SaveMyProfileBody.safeParse({ ...base, groupConfirmed: true, memberType: "Invalid" }).success, false);
    assert.equal((await client.query("SELECT show_contact FROM collector_profiles WHERE id='Collector'")).rows[0].show_contact, false);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

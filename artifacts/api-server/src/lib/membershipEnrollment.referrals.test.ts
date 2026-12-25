import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, test } from "node:test";
import { pool } from "@workspace/db";
import { assignExistingMembers, upsertProfileWithinEnrollment } from "./membershipEnrollment";
import { TERMS_VERSION, TERMS_DOCUMENTS } from "@workspace/api-zod/membership-terms";

after(async () => pool.end());

test("referral backfill is repeatable and new-profile attribution skips unknown, self, duplicate and edit cases", async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const table of [
      "collector_profiles", "membership_enrollment", "referral_codes", "member_referrals",
      "member_welcomes", "member_signup_notifications", "member_policy_acceptances", "member_terms_acceptances",
    ]) {
      await client.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING ALL) ON COMMIT DROP`);
    }
    await client.query(`INSERT INTO collector_profiles(id,name,email,phone,joined_at)
      VALUES('existing-referrer','Alex Original','Alex@example.invalid','test',now()-interval '1 year')`);

    await assignExistingMembers(client);
    const [{ code: originalCode }] = (await client.query(
      "SELECT code FROM referral_codes WHERE member_id='existing-referrer'",
    )).rows as Array<{ code: string }>;
    await assignExistingMembers(client);
    assert.deepEqual(
      (await client.query("SELECT member_id,code FROM referral_codes ORDER BY member_id")).rows,
      [{ member_id: "existing-referrer", code: originalCode }],
    );

    const base = {
      name: "New Collector", phone: "test-phone", shareCollection: true, showContact: false, releaseEmails: false,
      tradingPolicyAccepted: true, tradingPolicyVersion: TERMS_VERSION,
      tradingPolicySignature: "New Collector", acceptedPolicyIds: TERMS_DOCUMENTS.map(document => document.id),
    };
    await client.query(
      "INSERT INTO referral_codes(member_id,code) VALUES('self-referral','SELF-4444')",
    );
    const create = (id: string, email: string, referralCode?: string) => upsertProfileWithinEnrollment(client, {
      ...base, id, email, ...(referralCode ? { referralCode } : {}),
    });

    await create("valid-referral", " Valid.Member@Example.invalid ", originalCode);
    const [{ referrer_id: referrerId, email_hash: emailHash }] = (await client.query(
      "SELECT referrer_id,email_hash FROM member_referrals WHERE referred_id='valid-referral'",
    )).rows as Array<{ referrer_id: string; email_hash: string }>;
    assert.equal(referrerId, "existing-referrer");
    assert.equal(emailHash, createHash("sha256").update("valid.member@example.invalid").digest("hex"));

    await create("unknown-referral", "unknown@example.invalid", "NOT-A-CODE");
    await create("self-referral", "self@example.invalid", "SELF-4444");
    await create("duplicate-email-referral", "valid.member@example.invalid", originalCode);
    assert.equal((await client.query("SELECT count(*)::int AS count FROM member_referrals")).rows[0].count, 1);

    await create("edit-referral", "edit@example.invalid");
    await upsertProfileWithinEnrollment(client, {
      ...base, id: "edit-referral", email: "edit@example.invalid", name: "Edited Name", referralCode: originalCode,
    });
    assert.equal((await client.query("SELECT count(*)::int AS count FROM member_referrals")).rows[0].count, 1);
    assert.equal((await client.query("SELECT name FROM collector_profiles WHERE id='edit-referral'")).rows[0].name, "Edited Name");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

import assert from "node:assert/strict";
import { after, test } from "node:test";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { pool } from "@workspace/db";
import { TRADING_POLICY_TEXT, TRADING_POLICY_VERSION, validTradingAgreement } from "@workspace/api-zod/trading-policy";
import { TradingAgreementRequired, upsertProfileWithinEnrollment } from "./membershipEnrollment";
import { TERMS_VERSION, TERMS_DOCUMENTS } from "@workspace/api-zod/membership-terms";

after(async () => pool.end());

test("policy text matches the owner's uploaded document exactly", () => {
  const original = readFileSync("../../attached_assets/Pasted--Trust-Honesty-Fair-Trading-Policy-Welcome-to-our-colle_1793215186774.txt", "utf8");
  assert.equal(TRADING_POLICY_TEXT, original.replaceAll("\r\n", "\n").trimEnd());
});

test("agreement requires explicit acceptance, current version and a name signature", () => {
  const signed = { tradingPolicyAccepted: true, tradingPolicyVersion: TRADING_POLICY_VERSION, tradingPolicySignature: "Alex Collector" };
  assert.ok(validTradingAgreement(signed));
  for (const invalid of [
    {}, { ...signed, tradingPolicyAccepted: false }, { ...signed, tradingPolicyVersion: "old" },
    { ...signed, tradingPolicySignature: " " }, { ...signed, tradingPolicySignature: "123" },
    { ...signed, tradingPolicySignature: "A".repeat(121) },
  ]) assert.equal(validTradingAgreement(invalid), false);
});

test("new membership requires signed evidence atomically; edits cannot overwrite evidence or affect existing members", async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const table of ["collector_profiles", "membership_enrollment", "member_welcomes", "member_signup_notifications", "member_policy_acceptances", "member_terms_acceptances"]) {
      await client.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING ALL) ON COMMIT DROP`);
    }
    const base = { id: "policy-fixture", name: "Alex Collector", email: "policy-fixture@example.invalid", phone: "test-phone",
      shareCollection: true, showContact: false, releaseEmails: false };
    await assert.rejects(upsertProfileWithinEnrollment(client, base), TradingAgreementRequired);
    assert.equal((await client.query("SELECT count(*)::int n FROM collector_profiles")).rows[0].n, 0);
    assert.equal((await client.query("SELECT last_number FROM membership_enrollment")).rows[0].last_number, 0);
    await assert.rejects(upsertProfileWithinEnrollment(client, { ...base, tradingPolicyAccepted: false,
      tradingPolicyVersion: TRADING_POLICY_VERSION, tradingPolicySignature: "Alex Collector" }), TradingAgreementRequired);
    await upsertProfileWithinEnrollment(client, { ...base, tradingPolicyAccepted: true,
      tradingPolicyVersion: TERMS_VERSION, tradingPolicySignature: "  Alex Collector  ",
      acceptedPolicyIds: TERMS_DOCUMENTS.map(doc => doc.id) });
    const evidence = (await client.query("SELECT * FROM member_policy_acceptances")).rows;
    assert.equal(evidence.length, 1);
    assert.equal(evidence[0].member_id, base.id);
    assert.equal(evidence[0].signature, "Alex Collector");
    assert.equal(evidence[0].policy_version, TRADING_POLICY_VERSION);
    assert.equal(evidence[0].policy_text, TRADING_POLICY_TEXT);
    assert.equal(evidence[0].policy_sha256, createHash("sha256").update(TRADING_POLICY_TEXT).digest("hex"));
    assert.ok(evidence[0].accepted_at instanceof Date);
    await upsertProfileWithinEnrollment(client, { ...base, name: "Updated Name" });
    assert.deepEqual((await client.query("SELECT * FROM member_policy_acceptances")).rows, evidence);
    assert.equal((await client.query("SELECT last_number FROM membership_enrollment")).rows[0].last_number, 1);
    // Pre-existing profiles may still edit settings without a backfilled signature.
    await client.query("INSERT INTO collector_profiles(id,name,email,phone) VALUES('existing-policy-fixture','Existing','existing-policy@example.invalid','test-phone')");
    await upsertProfileWithinEnrollment(client, { ...base, id: "existing-policy-fixture", email: "existing-policy@example.invalid" });
    assert.equal((await client.query("SELECT count(*)::int n FROM member_policy_acceptances")).rows[0].n, 1);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

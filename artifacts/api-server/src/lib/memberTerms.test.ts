import assert from "node:assert/strict";
import { after, test } from "node:test";
import { readFileSync } from "node:fs";
import { pool } from "@workspace/db";
import { TERMS_DOCUMENTS, TERMS_VERSION, ARBITRATION_VERSION, TERMS_SNAPSHOT, CHECKBOX_ACCEPTANCE_EVIDENCE, validMembershipTerms } from "@workspace/api-zod/membership-terms";
import { readTermsStatus, recordTermsAcceptance, recordArbitrationOptOut, TermsAgreementError, termsSha256 } from "./memberTerms";

after(async () => pool.end());
const signed = {
  tradingPolicyAccepted: true, tradingPolicyVersion: TERMS_VERSION, tradingPolicySignature: "Test Collector",
  acceptedPolicyIds: TERMS_DOCUMENTS.map(doc => doc.id),
};

test("all four documents retain the owner's exact wording; duplicate liability file is identical", () => {
  const names = [
    "Pasted--Trust-Honesty-Fair-Trading-Policy-Welcome-to-our-colle_1793215186774.txt",
    "Pasted--Limitation-of-Liability-Release-and-Assumption-of-Risk_1793215436707.txt",
    "Pasted--Intellectual-Property-Disney-Disclaimer-Third-Party-Ri_1793215501026.txt",
    "Pasted--Binding-Arbitration-Agreement-and-Class-Action-Waiver-_1793216263328.txt",
  ];
  TERMS_DOCUMENTS.forEach((doc, i) => {
    assert.equal(doc.text, readFileSync(`../../attached_assets/${names[i]}`, "utf8").replaceAll("\r\n", "\n").trimEnd(), doc.id);
  });
  assert.equal(readFileSync(`../../attached_assets/${names[1]}`, "utf8"),
    readFileSync("../../attached_assets/Pasted--Limitation-of-Liability-Release-and-Assumption-of-Risk_1793215444956.txt", "utf8"));
});

test("all checkboxes, current version and signature required; old trading-only acceptance cannot pass", () => {
  assert.equal(validMembershipTerms(signed), true);
  for (const invalid of [{}, { ...signed, tradingPolicyAccepted: false },
    { ...signed, acceptedPolicyIds: signed.acceptedPolicyIds.slice(0, 3) },
    { ...signed, acceptedPolicyIds: ["trading", "trading", "liability", "arbitration"] as typeof signed.acceptedPolicyIds },
    { ...signed, tradingPolicyVersion: "2026-10-28" }, { ...signed, tradingPolicySignature: "" },
    { ...signed, tradingPolicySignature: "123" }]) assert.equal(validMembershipTerms(invalid), false);
});

test("combined checkbox evidence is accepted while incomplete, unchecked, and outdated consent is rejected", () => {
  const checked = { ...signed, tradingPolicySignature: CHECKBOX_ACCEPTANCE_EVIDENCE };
  assert.equal(validMembershipTerms(checked), true);
  assert.equal(validMembershipTerms({ ...checked, tradingPolicyAccepted: false }), false);
  assert.equal(validMembershipTerms({ ...checked, acceptedPolicyIds: [] }), false);
  assert.equal(validMembershipTerms({ ...checked, tradingPolicyVersion: 'old-version' }), false);
});

test("checkbox acceptance stores account, timestamp, all versioned documents, and accurate evidence without inventing a typed signature", async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("CREATE TEMP TABLE member_terms_acceptances (LIKE public.member_terms_acceptances INCLUDING ALL) ON COMMIT DROP");
    await recordTermsAcceptance(client, "checkbox-fixture", { ...signed, tradingPolicySignature: CHECKBOX_ACCEPTANCE_EVIDENCE });
    const { rows: [evidence] } = await client.query("SELECT * FROM member_terms_acceptances WHERE member_id='checkbox-fixture'");
    assert.equal(evidence.member_id, 'checkbox-fixture');
    assert.equal(evidence.signature, CHECKBOX_ACCEPTANCE_EVIDENCE);
    assert.equal(evidence.terms_snapshot, TERMS_SNAPSHOT);
    assert.equal(evidence.terms_version, TERMS_VERSION);
    assert.equal(evidence.arbitration_version, ARBITRATION_VERSION);
    assert.ok(evidence.accepted_at instanceof Date);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("existing member must accept, immutable evidence persists; opt-out is idempotent and does not revoke access or reset the deadline", async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const table of ["collector_profiles", "member_terms_acceptances"]) {
      await client.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING ALL) ON COMMIT DROP`);
    }
    await client.query(`INSERT INTO collector_profiles(id,name,email,phone,member_number,free_access_until)
      VALUES('terms-existing','Existing','terms@example.invalid','test',1,now()+interval '1 day')`);
    const before = (await client.query("SELECT * FROM collector_profiles")).rows;
    assert.equal((await readTermsStatus(client, "terms-existing")).accepted, false);
    await assert.rejects(recordTermsAcceptance(client, "terms-existing", {}), TermsAgreementError);
    await recordTermsAcceptance(client, "terms-existing", signed);
    const evidence = (await client.query("SELECT * FROM member_terms_acceptances")).rows[0];
    assert.equal(evidence.terms_snapshot, TERMS_SNAPSHOT);
    assert.equal(evidence.terms_sha256, termsSha256);
    assert.equal(evidence.signature, "Test Collector");
    assert.equal(evidence.member_id, "terms-existing");
    assert.equal(evidence.terms_version, TERMS_VERSION);
    assert.equal(evidence.arbitration_version, ARBITRATION_VERSION);
    assert.ok(evidence.accepted_at instanceof Date);
    const accepted = await readTermsStatus(client, "terms-existing");
    assert.equal(accepted.accepted, true);
    assert.equal(accepted.arbitrationVersion, ARBITRATION_VERSION);
    assert.equal(new Date(accepted.arbitrationOptOutDeadline!).getTime() - new Date(accepted.acceptedAt!).getTime(), 30 * 86400000);
    await recordTermsAcceptance(client, "terms-existing", { ...signed, tradingPolicySignature: "Changed Name" });
    assert.deepEqual((await client.query("SELECT * FROM member_terms_acceptances")).rows[0], evidence);
    const optedOut = await recordArbitrationOptOut(client, "terms-existing");
    assert.ok(optedOut.arbitrationOptedOutAt);
    assert.equal(optedOut.accepted, true);
    assert.equal(optedOut.arbitrationOptOutDeadline, accepted.arbitrationOptOutDeadline);
    assert.deepEqual(await recordArbitrationOptOut(client, "terms-existing"), optedOut);
    assert.ok((await client.query("SELECT arbitration_optout_notice FROM member_terms_acceptances")).rows[0].arbitration_optout_notice.includes("terms@example.invalid"));
    assert.deepEqual((await client.query("SELECT * FROM collector_profiles")).rows, before);
    await client.query("UPDATE member_terms_acceptances SET accepted_at=now()-interval '31 days',arbitration_opted_out_at=NULL,arbitration_optout_notice=NULL");
    await assert.rejects(recordArbitrationOptOut(client, "terms-existing"), TermsAgreementError);
  } finally {
    await client.query("ROLLBACK"); client.release();
  }
});

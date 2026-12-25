import assert from "node:assert/strict";
import { after, test } from "node:test";
import { pool } from "@workspace/db";
import { upsertProfileWithinEnrollment, assignExistingMembers } from "./membershipEnrollment";
import { processWelcomeQueue, readWelcome, dismissWelcome } from "./memberWelcomes";
import { welcomeMessage, welcomeSubject, welcomeEmail } from "./welcomeContent";
import { TERMS_VERSION as TRADING_POLICY_VERSION, TERMS_DOCUMENTS } from "@workspace/api-zod/membership-terms";

after(async () => pool.end());
test("only new completed profiles get one welcome; exact text, delivery, retries and dismissal are independent", async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const table of ["collector_profiles", "membership_enrollment", "referral_codes", "member_welcomes", "member_signup_notifications", "member_policy_acceptances", "member_terms_acceptances"]) {
      await client.query(`CREATE TEMP TABLE ${table} (LIKE public.${table} INCLUDING ALL) ON COMMIT DROP`);
    }
    await client.query(`INSERT INTO collector_profiles(id,name,email,phone,joined_at)
      VALUES('existing','Existing Member','existing@example.invalid','test',now()-interval '1 year')`);
    await assignExistingMembers(client);
    assert.equal((await client.query("SELECT count(*)::int AS n FROM member_welcomes")).rows[0].n, 0);
    const input = {
      id: "new", name: "  Alex   Collector ", phone: "test-phone", email: "new@example.invalid",
      shareCollection: false, showContact: false, releaseEmails: false,
      tradingPolicyAccepted:true,tradingPolicyVersion:TRADING_POLICY_VERSION,tradingPolicySignature:"Alex Collector",
      acceptedPolicyIds: TERMS_DOCUMENTS.map(doc => doc.id),
    };
    await upsertProfileWithinEnrollment(client, input);
    const exact = "Hi Alex, welcome to The Park Collectors App! Thanks for joining us — we are collectors too, and this app was built by people who share your love for these buckets. Track your collection, build your wishlist, and buy, sell, and trade with fellow members. We are working hard to build the most accurate and secure collectors buy, sale, and trade app out there — so if you have a suggestion, spot a bucket we are missing, or need anything at all, just let us know. Happy collecting!\n\n— Jeremy, Here We Go Vacations";
    assert.equal(welcomeMessage(input.name), exact);
    assert.equal(welcomeSubject, "Welcome to The Park Collectors App!");
    assert.equal(welcomeEmail(exact).text, exact);
    assert.ok(welcomeEmail("<Alex>").html.includes("&lt;Alex&gt;"));
    await upsertProfileWithinEnrollment(client, { ...input, name: "Edited Name" });
    await upsertProfileWithinEnrollment(client, { ...input, id: "existing", email: "existing@example.invalid" });
    assert.equal((await client.query("SELECT count(*)::int AS n FROM member_welcomes")).rows[0].n, 1);
    assert.equal((await readWelcome(client, "existing")).message, null);
    assert.equal((await readWelcome(client, "another-member")).message, null);
    assert.equal((await readWelcome(client, "new")).message, exact);
    const delivered: string[] = [];
    const sender = async (email: string, message: string, key: string) => {
      assert.equal(email, input.email);
      assert.equal(message, exact);
      delivered.push(key);
    };
    await processWelcomeQueue(client, async () => { throw new Error("Simulated network outage"); });
    assert.equal((await client.query("SELECT status FROM member_welcomes")).rows[0].status, "retry");
    await client.query("UPDATE member_welcomes SET next_attempt_at=now()");
    await processWelcomeQueue(client, sender);
    await processWelcomeQueue(client, sender);
    assert.deepEqual(delivered, ["member-welcome-new"]);
    assert.equal((await readWelcome(client, "new")).message, exact, "email does not dismiss the in-app welcome");
    await dismissWelcome(client, "new");
    await dismissWelcome(client, "new");
    assert.equal((await readWelcome(client, "new")).message, null);
    const sent = (await client.query("SELECT status,email_sent_at,dismissed_at FROM member_welcomes")).rows[0];
    assert.equal(sent.status, "sent");
    assert.ok(sent.email_sent_at && sent.dismissed_at);

    // A crash-recovered uncertain delivery older than Resend's deduplication
    // window must never send again automatically.
    await client.query(`UPDATE member_welcomes SET status='sending',locked_at=now()-interval '2 days',
      first_attempt_at=now()-interval '2 days'`);
    await processWelcomeQueue(client, sender);
    assert.equal(delivered.length, 1);
    assert.equal((await client.query("SELECT status FROM member_welcomes")).rows[0].status, "failed");
  } finally { await client.query("ROLLBACK"); client.release(); }
});

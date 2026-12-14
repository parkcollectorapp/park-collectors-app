import assert from "node:assert/strict";
import { test } from "node:test";
import { buildAppFeedbackEmail, processAppFeedbackEmailQueue } from "./appFeedbackEmails";

function queueFixture() {
  const feedback = {
    member_id: "member-1",
    rating: 4,
    likes: "A useful app",
    dislikes: null,
    improvements: "More filters",
    submitted_at: "2026-12-14T12:00:00.000Z",
  };
  const state = { status: "pending", attempts: 0, ready: true, error: null as string | null };
  const client = {
    async query(sql: string, values: unknown[] = []) {
      if (sql.includes("UPDATE member_app_feedback SET email_status='retry',email_locked_at=NULL")
        && !sql.includes("email_error=$2")) return { rows: [] };
      if (sql.includes("UPDATE member_app_feedback SET email_status='failed'")) return { rows: [] };
      if (sql.includes("UPDATE member_app_feedback SET email_status='sending'")) {
        if ((state.status !== "pending" && state.status !== "retry") || !state.ready) return { rows: [] };
        state.status = "sending";
        state.ready = false;
        state.attempts += 1;
        return { rows: [{ ...feedback, email_attempts: state.attempts }] };
      }
      if (sql.startsWith("SELECT name FROM collector_profiles")) {
        return { rows: [{ name: "Pat Collector" }] };
      }
      if (sql.includes("SET email_status='sent'")) {
        state.status = "sent";
        return { rows: [] };
      }
      if (sql.includes("email_error=$2")) {
        state.status = "retry";
        state.ready = false;
        state.error = String(values[1]);
        return { rows: [] };
      }
      throw new Error(`Unexpected email queue query: ${sql}`);
    },
  };
  return { client, state };
}

test("feedback email includes the saved answers and escapes member content", () => {
  const email = buildAppFeedbackEmail({
    member_id: "member-1",
    rating: 5,
    likes: "<script>alert(1)</script>",
    dislikes: null,
    improvements: "Add filters",
    submitted_at: "2026-12-14T12:00:00.000Z",
  }, "Pat & Collector");
  assert.match(email.subject, /5\/5/);
  assert.match(email.text, /What they dislike:\nNo response provided/);
  assert.match(email.html, /Pat &amp; Collector/);
  assert.doesNotMatch(email.html, /<script>/);
  assert.match(email.html, /&lt;script&gt;/);
});

test("email queue retries failures and sends each member response once", async () => {
  const oldRecipient = process.env.POPCORN_ADMIN_EMAIL;
  process.env.POPCORN_ADMIN_EMAIL = "owner@example.invalid";
  const { client, state } = queueFixture();
  const keys: string[] = [];
  let failOnce = true;
  const send = async (to: string, message: { subject: string }, key: string) => {
    assert.equal(to, "owner@example.invalid");
    assert.match(message.subject, /New app feedback/);
    keys.push(key);
    if (failOnce) {
      failOnce = false;
      throw new Error("simulated provider outage");
    }
    return "resend-message-id";
  };
  try {
    await processAppFeedbackEmailQueue(client as never, send);
    assert.equal(state.status, "retry");
    assert.equal(state.error, "App feedback email delivery could not be confirmed.");
    state.ready = true;
    await processAppFeedbackEmailQueue(client as never, send);
    assert.equal(state.status, "sent");
    await processAppFeedbackEmailQueue(client as never, send);
    assert.equal(keys.length, 2);
    assert.deepEqual(keys, ["owner-app-feedback-member-1", "owner-app-feedback-member-1"]);
  } finally {
    if (oldRecipient === undefined) delete process.env.POPCORN_ADMIN_EMAIL;
    else process.env.POPCORN_ADMIN_EMAIL = oldRecipient;
  }
});

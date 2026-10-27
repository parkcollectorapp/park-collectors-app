import assert from "node:assert/strict";
import { test } from "node:test";
import { hasLifetimeMembership } from "./lifetimeMembership";
import { membershipState, freeYearSpotsLeft } from "./membershipPolicy";

test("only the two approved accounts get lifetime membership, normalized by email", () => {
  assert.equal(hasLifetimeMembership("herewegotravel23@gmail.com"), true);
  assert.equal(hasLifetimeMembership(" SAMMYWHITE83@GMAIL.COM "), true);
  assert.equal(hasLifetimeMembership("jeremybratcher15@gmail.com"), false);
  assert.equal(hasLifetimeMembership("other@example.invalid"), false);
  assert.equal(hasLifetimeMembership(""), false);
});

test("lifetime access never expires or requires Stripe; ordinary membership is unchanged", () => {
  for (const status of [null, "active", "canceled", "past_due", "unpaid"]) {
    assert.equal(membershipState("2020-01-01", status, new Date("2100-01-01"), true), "active");
  }
  assert.equal(membershipState(null, null, new Date(), true), "active");
  assert.equal(membershipState("2020-01-01"), "pending_subscription");
  assert.equal(membershipState(null, "canceled"), "paused");
  assert.equal(freeYearSpotsLeft(2), 48);
});

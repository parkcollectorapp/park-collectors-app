import assert from "node:assert/strict";
import { test } from "node:test";
import { labelFailureDetails } from "./easyPostLabels";

test("shows the upstream rejection code and reason rather than guessing from HTTP 422", () => {
  assert.deepEqual(labelFailureDetails({ error: {
    code: "SHIPMENT.POSTAGE.FAILURE",
    message: "Unable to purchase postage.",
    errors: [{ field: "from_address.street1", message: "House number is missing", suggestion: "PRIVATE ADDRESS" }],
  } }), {
    code: "SHIPMENT.POSTAGE.FAILURE",
    detail: "Unable to purchase postage. · from_address.street1: House number is missing",
  });
});

test("supports string field errors, removes duplicates, and excludes arbitrary response metadata", () => {
  const details = labelFailureDetails({ error: {
    code: "PAYMENT_REQUIRED", message: "Add funds.", errors: ["Add funds.", "Balance is too low."],
    request: { authorization: "PRIVATE" }, address: "PRIVATE",
  } });
  assert.deepEqual(details, { code: "PAYMENT_REQUIRED", detail: "Add funds. · Balance is too low." });
});

test("does not expose malformed error bodies or treat them as confirmed success", () => {
  for (const payload of [null, "HTML", {}, { error: null }, { error: "PRIVATE" }, { error: [] }]) {
    assert.deepEqual(labelFailureDetails(payload), { code: null, detail: "" });
  }
  assert.deepEqual(labelFailureDetails({ error: { code: "<script>", message: 123, errors: [{}] } }), { code: null, detail: "" });
});

test("bounds provider messages, strips control characters and redacts echoed credentials", () => {
  const result = labelFailureDetails({ error: {
    code: "SHIPMENT.INVALID",
    message: "Oops\nsecret-fixture EZAKprivatefixture sk_live_privatefixture",
    errors: Array.from({ length: 100 }, (_, i) => `${i} ${"x".repeat(1000)}`),
  } }, "secret-fixture");
  assert.ok(result.detail.length <= 900);
  assert.ok(!result.detail.includes("\n"));
  assert.ok(!result.detail.includes("secret-fixture"));
  assert.ok(!result.detail.includes("EZAKprivatefixture"));
  assert.ok(!result.detail.includes("sk_live_privatefixture"));
  assert.ok(result.detail.includes("[redacted]"));
});

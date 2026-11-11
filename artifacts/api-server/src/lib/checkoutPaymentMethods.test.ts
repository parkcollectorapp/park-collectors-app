import assert from "node:assert/strict";
import { test } from "node:test";
import {
  HOSTED_CHECKOUT_OPTIONS,
  MARKETPLACE_CHECKOUT_OPTIONS,
  MEMBERSHIP_CHECKOUT_OPTIONS,
} from "./checkoutPaymentMethods";

const financingMethods = [
  "affirm", "afterpay_clearpay", "alma", "billie", "klarna",
  "scalapay", "sequra", "sunbit", "zip",
];

for (const [flow, options] of [
  ["marketplace", MARKETPLACE_CHECKOUT_OPTIONS],
  ["membership", MEMBERSHIP_CHECKOUT_OPTIONS],
] as const) {
  test(`${flow} checkout excludes every supported payment-plan provider`, () => {
    assert.equal(options.ui_mode, "hosted_page");
    assert.deepEqual(options.excluded_payment_method_types, financingMethods);
  });

  test(`${flow} checkout preserves Dashboard-controlled cards and eligible wallets`, () => {
    assert.equal("payment_method_types" in options, false);
    assert.equal("allowed_payment_method_types" in options, false);
    assert.equal("automatic_payment_methods" in options, false);
    for (const method of ["card", "link", "cashapp", "amazon_pay"]) {
      assert.equal((options.excluded_payment_method_types as string[]).includes(method), false);
    }
  });
}

test("app restrictions do not mutate the unrestricted hosted-checkout defaults", () => {
  assert.deepEqual(HOSTED_CHECKOUT_OPTIONS, { ui_mode: "hosted_page" });
});

import assert from "node:assert/strict";
import { test } from "node:test";
import type Stripe from "stripe";
import { retireMembershipBilling } from "./retireMembershipBilling";

test("retires only membership billing, skips canceled subscriptions and marketplace sessions", async () => {
  const canceled: unknown[][] = [];
  const expired: string[] = [];
  const stream = (data: unknown[]) => (async function* () { yield* data; })();
  const stripe = {
    subscriptions: {
      list: () => stream([
        { id: "sub_membership", status: "active", metadata: { collectorProfileId: "fixture" }, items: { data: [] } },
        { id: "sub_trial", status: "trialing", metadata: { collectorProfileId: "fixture" }, items: { data: [] } },
        { id: "sub_already_canceled", status: "canceled", metadata: { collectorProfileId: "fixture" }, items: { data: [] } },
        { id: "sub_other", status: "active", metadata: {}, items: { data: [{ price: { id: "price_unrelated_fixture" } }] } },
      ]),
      cancel: async (...args: unknown[]) => { canceled.push(args); },
    },
    checkout: { sessions: {
      list: () => stream([
        { id: "cs_membership", metadata: { collectorProfileId: "fixture", membershipPlan: "annual" } },
        { id: "cs_marketplace", metadata: { orderId: "fixture" } },
      ]),
      expire: async (id: string) => { expired.push(id); },
    } },
  } as unknown as Stripe;
  assert.deepEqual(await retireMembershipBilling(stripe), { canceled: 2, expired: 1 });
  assert.deepEqual(canceled, [
    ["sub_membership", { invoice_now: false, prorate: false }],
    ["sub_trial", { invoice_now: false, prorate: false }],
  ]);
  assert.deepEqual(expired, ["cs_membership"]);
});

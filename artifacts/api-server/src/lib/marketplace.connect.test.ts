import test from "node:test";
import assert from "node:assert/strict";
import type Stripe from "stripe";
import { Marketplace } from "./marketplace";

function fixture() {
  let savedId: string | undefined;
  let created = 0;
  let linked = 0;
  let unlocked = 0;
  let failLink = false;
  let transfers = "pending", payouts = "pending", closed = false;
  const sql = {
    query: async (query: string, params?: unknown[]) => {
      if (query.startsWith("SELECT stripe_account_id")) {
        assert.equal(params?.[0], "member_fixture");
        return { rows: savedId ? [{ stripe_account_id: savedId }] : [] };
      }
      if (query.startsWith("INSERT INTO seller_payout_accounts")) {
        assert.equal(params?.[0], "member_fixture");
        savedId = params?.[1] as string;
      }
      if (query.includes("pg_advisory_unlock")) unlocked++;
      return { rows: [] };
    },
  };
  const stripe = {
    accounts: { retrieve: async () => ({ country: "US" }) },
    v2: { core: {
      accounts: {
        create: async (params: Stripe.V2.Core.AccountCreateParams, options: { idempotencyKey: string }) => {
          assert.equal(params.dashboard, "express");
          assert.equal(params.contact_email, "member@example.com");
          assert.deepEqual(params.identity, { country: "US" });
          assert.deepEqual(params.defaults?.responsibilities, { fees_collector: "application", losses_collector: "application" });
          assert.equal(params.configuration?.recipient?.capabilities?.stripe_balance?.stripe_transfers?.requested, true);
          assert.equal(params.metadata?.collectorProfileId, "member_fixture");
          assert.equal(options.idempotencyKey, "market-seller-v2:member_fixture");
          created++;
          return { id: "acct_fixture" };
        },
        retrieve: async (id: string, params: Stripe.V2.Core.AccountRetrieveParams) => {
          assert.equal(id, savedId);
          assert.deepEqual(params.include, ["configuration.recipient", "requirements"]);
          return { closed, configuration: { recipient: { capabilities: { stripe_balance: {
            stripe_transfers: { status: transfers }, payouts: { status: payouts },
          } } } } };
        },
      },
      accountLinks: { create: async (params: Stripe.V2.Core.AccountLinkCreateParams) => {
        assert.equal(params.account, savedId, "account must be persisted against the member before generating a link");
        assert.equal(params.use_case.type, "account_onboarding");
        assert.equal(params.use_case.account_onboarding?.refresh_url, "https://example.com/listings?payouts=refresh");
        assert.equal(params.use_case.account_onboarding?.return_url, "https://example.com/listings?payouts=return");
        linked++;
        if (failLink) throw new Error("Stripe link temporarily unavailable");
        return { account: savedId, url: "https://connect.stripe.com/setup/fixture" };
      } },
    } },
  } as unknown as Stripe;
  return {
    market: new Marketplace(sql as never, stripe),
    member: { id: "member_fixture", email: "member@example.com" },
    counts: () => ({ created, linked, unlocked }),
    status: (t: string, p: string, c = false) => { transfers = t; payouts = p; closed = c; },
    failLink: (fail: boolean) => { failLink = fail; },
  };
}

test("Accounts v2 creates and links a member Express account; return/refresh resumes it without duplicates", async () => {
  const f = fixture();
  assert.equal((await f.market.payoutStatus(f.member.id)).connected, false);
  await f.market.onboard(f.member, "https://example.com");
  await f.market.onboard(f.member, "https://example.com");
  assert.deepEqual(f.counts(), { created: 1, linked: 2, unlocked: 2 });
  assert.equal((await f.market.payoutStatus(f.member.id)).ready, false);
  f.status("active", "pending");
  assert.equal((await f.market.payoutStatus(f.member.id)).ready, false);
  f.status("pending", "active");
  assert.equal((await f.market.payoutStatus(f.member.id)).ready, false);
  f.status("active", "active");
  assert.equal((await f.market.payoutStatus(f.member.id)).ready, true);
  f.status("active", "active", true);
  assert.equal((await f.market.payoutStatus(f.member.id)).ready, false);
});

test("an onboarding-link failure retains the connected account and releases its lock for retry", async () => {
  const f = fixture();
  f.failLink(true);
  await assert.rejects(f.market.onboard(f.member, "https://example.com"), /temporarily unavailable/);
  f.failLink(false);
  await f.market.onboard(f.member, "https://example.com");
  assert.deepEqual(f.counts(), { created: 1, linked: 2, unlocked: 2 });
});

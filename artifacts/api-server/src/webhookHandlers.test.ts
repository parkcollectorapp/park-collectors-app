import assert from "node:assert/strict";
import { mock, test } from "node:test";
import Stripe from "stripe";
import { StripeSync } from "stripe-replit-sync";

// Test-only credentials; no network or real Stripe account is contacted.
const secret="whsec_membership_test_fixture";
const sync=new StripeSync({
  stripeSecretKey:"sk_test_membership_fixture",stripeWebhookSecret:secret,
  stripeAccountId:"acct_fixture",poolConfig:{connectionString:"postgres://invalid/unused"},
});
const events: string[]=[];
mock.method(sync,"processEvent",async(event:Stripe.Event)=>{events.push(event.type);});
mock.module(new URL("./stripeClient.ts",import.meta.url).href,{namedExports:{
  stripeReady:()=>true,getStripeSync:()=>sync,
}});
const {WebhookHandlers}=await import("./webhookHandlers");
test("raw signed checkout/subscription webhooks verify; tampered payloads are rejected",async()=>{
  for (const type of ["checkout.session.completed","customer.subscription.updated","customer.subscription.deleted"]) {
    const payload=JSON.stringify({id:`evt_${type}`,object:"event",type,data:{object:{id:"fixture"}}});
    const signature=Stripe.webhooks.generateTestHeaderString({payload,secret});
    await WebhookHandlers.processWebhook(Buffer.from(payload),signature);
    await assert.rejects(WebhookHandlers.processWebhook(Buffer.from(payload+" "),signature));
  }
  assert.deepEqual(events,["checkout.session.completed","customer.subscription.updated","customer.subscription.deleted"]);
});

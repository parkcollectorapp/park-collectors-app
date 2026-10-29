import assert from "node:assert/strict";
import { mock, test } from "node:test";
import Stripe from "stripe";

// Test-only credentials; no network or real Stripe account is contacted.
const secret="whsec_membership_test_fixture";
const events: string[]=[];
const forwarded: string[]=[];
const verified = (payload: Buffer,signature: string) => Stripe.webhooks.constructEvent(payload,signature,secret);
const sync={processWebhook:async(payload: Buffer,signature: string)=>{events.push(verified(payload,signature).type);}};
mock.module(new URL("./stripeClient.ts",import.meta.url).href,{namedExports:{
  stripeReady:()=>true,getStripeSync:()=>sync,
  getStripeClient:()=>({webhooks:{constructEvent:verified}}),
}});
mock.module(new URL("./lib/marketplace.ts",import.meta.url).href,{namedExports:{
  withMarketplace:async(fn:(service:any)=>Promise<void>)=>fn({processEvent:async()=>{}}),
}});
mock.module(new URL("./lib/referrals.ts",import.meta.url).href,{namedExports:{
  processReferralEvent:async(event:Stripe.Event)=>{forwarded.push(event.type);},
}});
const {WebhookHandlers}=await import("./webhookHandlers");
test("raw signed checkout/subscription/referral webhooks verify; tampered payloads are rejected",async()=>{
  const types=["checkout.session.completed","customer.subscription.updated","customer.subscription.deleted","invoice.paid","invoice.payment_succeeded"];
  for (const type of types) {
    const payload=JSON.stringify({id:`evt_${type}`,object:"event",type,data:{object:{id:"fixture"}}});
    const signature=Stripe.webhooks.generateTestHeaderString({payload,secret});
    await WebhookHandlers.processWebhook(Buffer.from(payload),signature);
    await assert.rejects(WebhookHandlers.processWebhook(Buffer.from(payload+" "),signature));
  }
  assert.deepEqual(events,types);
  assert.deepEqual(forwarded,types,"only signature-verified events reach referral processing");
});

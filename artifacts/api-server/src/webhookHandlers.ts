import { getStripeClient, getStripeSync, stripeReady } from "./stripeClient";
import { withMarketplace } from "./lib/marketplace";
import { processReferralEvent } from "./lib/referrals";
import { processMembershipPaymentEvent } from "./lib/membershipPurchases";
import { pool } from '@workspace/db';
import { ReleaseRequests } from './lib/releaseRequests';

export class WebhookHandlers {
  static async processWebhook(payload: Buffer, signature: string) {
    if (!stripeReady()) throw new Error("Stripe is not ready.");
    // Signature validation, event deduplication, and subscription synchronization
    // are handled by StripeSync. Access reads that synchronized status directly.
    await getStripeSync().processWebhook(payload, signature);
    // Application orders are not Stripe-managed subscription entities. Verify
    // the same raw event before updating them, and retrieve payment state from
    // Stripe rather than trusting a browser redirect or an event's amounts.
    const event = getStripeClient().webhooks.constructEvent(payload, signature, process.env.STRIPE_WEBHOOK_SECRET!);
    const object=event.data.object as unknown as {id:string;metadata?:Record<string,string>};
    if(event.type.startsWith('checkout.session.')&&object.metadata?.releaseRequestId){
      const sql=await pool.connect();
      try{await new ReleaseRequests(sql,getStripeClient()).processCheckoutEvent(object.id,object.metadata.releaseRequestId);}
      finally{sql.release();}
    }
    if(['charge.refunded','charge.dispute.created','refund.updated','refund.failed'].includes(event.type)){
      const objectWithCharge=event.data.object as unknown as {charge?:string;id:string};
      const sql=await pool.connect();
      try{await new ReleaseRequests(sql,getStripeClient()).processChargeEvent(objectWithCharge.charge??objectWithCharge.id);}
      finally{sql.release();}
    }
    await withMarketplace(service => service.processEvent(event));
    await processReferralEvent(event);
    await processMembershipPaymentEvent(event);
  }
}

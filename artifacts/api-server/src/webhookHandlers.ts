import { getStripeClient, getStripeSync, stripeReady } from "./stripeClient";
import { withMarketplace } from "./lib/marketplace";
import { processReferralEvent } from "./lib/referrals";
import { processMembershipPaymentEvent } from "./lib/membershipPurchases";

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
    await withMarketplace(service => service.processEvent(event));
    await processReferralEvent(event);
    await processMembershipPaymentEvent(event);
  }
}

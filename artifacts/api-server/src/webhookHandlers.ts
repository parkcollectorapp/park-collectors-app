import { getStripeSync, stripeReady } from "./stripeClient";

export class WebhookHandlers {
  static async processWebhook(payload: Buffer, signature: string) {
    if (!stripeReady()) throw new Error("Stripe is not ready.");
    // Signature validation, event deduplication, and subscription synchronization
    // are handled by StripeSync. Access reads that synchronized status directly.
    await getStripeSync().processWebhook(payload, signature);
  }
}

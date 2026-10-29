import { randomUUID } from "node:crypto";
import type Stripe from "stripe";
import { enqueueMarketplaceEmails } from "./marketplaceEmails";
import { quoteOrderLabel, buyOrderLabel } from "./marketplaceLabels";
import type { LabelAddress, LabelParcel, LabelProvider } from "./easyPostLabels";
import { pool, type PoolClient } from "@workspace/db";
import { getStripeClient, stripeReady } from "../stripeClient";
import { MarketplaceError, mayAct, saleAmounts } from "./marketplacePolicy";
import { MARKETPLACE_FEES } from "@workspace/api-zod/marketplace-policy";
import { MARKETPLACE_CHECKOUT_OPTIONS } from "./checkoutPaymentMethods";
import { verifyShippingQuote, validateDeliveryAddress, assertShippingPaymentMode, type DeliveryAddress, type ShippingQuote } from "./marketplaceShipping";

// A small injectable database surface also allows transaction-local temporary
// tables in tests. Production always uses the application's PostgreSQL pool.
type SqlClient = Pick<PoolClient, "query">;
type Order = {
  id: string; listing_id: number | null; buyer_id: string; seller_id: string;
  seller_account_id: string; bucket_id: string; bucket_name: string; state: string;
  item_cents: number; shipping_cents: number; gross_cents: number; fee_cents: number; net_cents: number;
  platform_fee_cents: number | null; processing_fee_cents: number | null; fee_model: string | null;
  shipping_quote: ShippingQuote | null; shipping_details: ReturnType<typeof validateDeliveryAddress> | null;
  checkout_session_id: string | null; payment_intent_id: string | null; charge_id: string | null;
  transfer_id: string | null; refund_id: string | null;
  label_state: string | null;
};

export class Marketplace {
  constructor(private sql: SqlClient, private stripe: Stripe, private labelProvider?: LabelProvider) {}

  private async labelPayment(order: { charge_id: string | null; gross_cents: number }) {
    if (!order.charge_id) throw new MarketplaceError("Verified payment is required for a label.", 409);
    const charge = await this.stripe.charges.retrieve(order.charge_id);
    if (!charge.paid || charge.refunded || charge.disputed || charge.amount_refunded > 0 || charge.amount !== order.gross_cents || typeof charge.livemode !== "boolean")
      throw new MarketplaceError("This payment cannot fund a shipping label.", 409);
    return charge.livemode;
  }

  async quoteLabel(id: string, actor: string, admin: boolean, input: { fromAddress: LabelAddress; parcel?: LabelParcel }) {
    return this.withOrderLock(id, () => quoteOrderLabel(this.sql, id, actor, admin, input, order => this.labelPayment(order), this.labelProvider));
  }

  async buyLabel(id: string, actor: string, admin: boolean, input: { shipmentId: string; rateId: string }) {
    return this.withOrderLock(id, () => buyOrderLabel(this.sql, id, actor, admin, input, order => this.labelPayment(order), this.labelProvider));
  }

  async order(id: string) {
    const { rows: [order] } = await this.sql.query<Order>("SELECT * FROM marketplace_orders WHERE id=$1", [id]);
    if (!order) throw new MarketplaceError("Order not found.", 404);
    return order;
  }

  async payoutStatus(memberId: string) {
    const { rows: [stored] } = await this.sql.query("SELECT stripe_account_id FROM seller_payout_accounts WHERE member_id=$1", [memberId]);
    if (!stored) return { connected: false, ready: false, checkoutAvailable: stripeReady(), message: "Connect a Stripe payout account before buyers can purchase your listings." };
    const account = await this.stripe.v2.core.accounts.retrieve(stored.stripe_account_id, {
      include: ["configuration.recipient", "requirements"],
    });
    const balance = account.configuration?.recipient?.capabilities?.stripe_balance;
    const ready = !account.closed && balance?.stripe_transfers?.status === "active" && balance?.payouts?.status === "active";
    return { connected: true, ready: !!ready, checkoutAvailable: stripeReady(), message: ready ? "Stripe payout account is ready." : "Finish Stripe onboarding and resolve any verification requirements before a sale." };
  }

  async onboard(member: { id: string; email: string }, origin: string) {
    await this.sql.query("SELECT pg_advisory_lock(hashtextextended($1,0))", [`market-seller:${member.id}`]);
    try {
      const { rows: [stored] } = await this.sql.query("SELECT stripe_account_id FROM seller_payout_accounts WHERE member_id=$1", [member.id]);
      let accountId = stored?.stripe_account_id;
      if (!accountId) {
        const platform = await this.stripe.accounts.retrieve(null);
        const account = await this.stripe.v2.core.accounts.create({
          dashboard: "express",
          contact_email: member.email,
          identity: { country: platform.country ?? "US" },
          defaults: { responsibilities: { fees_collector: "application", losses_collector: "application" } },
          configuration: { recipient: { capabilities: { stripe_balance: { stripe_transfers: { requested: true } } } } },
          metadata: { collectorProfileId: member.id },
        }, { idempotencyKey: `market-seller-v2:${member.id}` });
        accountId = account.id;
        await this.sql.query("INSERT INTO seller_payout_accounts (member_id,stripe_account_id) VALUES ($1,$2)", [member.id, accountId]);
      }
      return this.stripe.v2.core.accountLinks.create({
        account: accountId,
        use_case: { type: "account_onboarding", account_onboarding: {
          refresh_url: `${origin}/listings?payouts=refresh`,
          return_url: `${origin}/listings?payouts=return`,
        } },
      });
    } finally {
      await this.sql.query("SELECT pg_advisory_unlock(hashtextextended($1,0))", [`market-seller:${member.id}`]);
    }
  }

  async checkout(listingId: number, buyerId: string, origin: string, shipping: { quoteToken: string; address: DeliveryAddress }) {
    // Never allow live platform funds to be automatically paid into the owner's
    // bank while an order is waiting for delivery. Do not change global settings.
    const platform = await this.stripe.accounts.retrieve(null);
    const testMode = !!process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_");
    if (!testMode && platform.settings?.payouts?.schedule?.interval !== "manual") {
      throw new MarketplaceError("The owner must set the platform's Stripe payout schedule to manual before marketplace payments can open.", 503);
    }
    await this.sql.query("BEGIN");
    let orderId: string;
    try {
      const { rows: [listing] } = await this.sql.query(
        `SELECT l.*,coalesce(l.item_title,b.name) AS bucket_name FROM listings l LEFT JOIN buckets b ON b.id=l.bucket_id WHERE l.id=$1 FOR UPDATE OF l`, [listingId]);
      if (!listing || listing.type === "trade") throw new MarketplaceError("This listing is not available for purchase.", 404);
      if (listing.review_status !== "approved") throw new MarketplaceError("This listing is awaiting owner approval and cannot be purchased.", 409);
      if (listing.member_id === buyerId) throw new MarketplaceError("You cannot buy your own listing.", 400);
      const shippingQuote = verifyShippingQuote(shipping.quoteToken, listing, buyerId);
      assertShippingPaymentMode(shippingQuote, testMode);
      const shippingDetails = validateDeliveryAddress(shipping.address, shippingQuote);
      if (listing.status !== "listed") {
        const { rows: [existing] } = await this.sql.query("SELECT id FROM marketplace_orders WHERE listing_id=$1 AND buyer_id=$2 AND state='listed'", [listingId, buyerId]);
        if (listing.status === "reserved" && existing) {
          const oldOrder = await this.order(existing.id);
          // jsonb key order is not stable; compare address fields explicitly.
          const prior = oldOrder.shipping_details;
          const sameAddress = prior?.name === shippingDetails.name && Object.entries(shippingDetails.address)
            .every(([key, value]) => ((prior.address as unknown as Record<string, unknown>)?.[key] ?? "") === (value ?? ""));
          if (oldOrder.fee_model !== MARKETPLACE_FEES.model || oldOrder.shipping_quote?.postalCode !== shippingQuote.postalCode ||
              oldOrder.shipping_cents !== shippingQuote.shippingCents || !sameAddress)
            throw new MarketplaceError("An existing checkout uses a different quote or address. Cancel that unpaid reservation in My orders before starting a new one.");
          orderId = existing.id;
        }
        else throw new MarketplaceError("This listing is already reserved or sold.");
      } else {
        const payout = await this.payoutStatus(listing.member_id);
        if (!payout.ready) throw new MarketplaceError("The seller must finish Stripe payout onboarding before this listing can be purchased.");
        const { rows: [seller] } = await this.sql.query("SELECT stripe_account_id FROM seller_payout_accounts WHERE member_id=$1", [listing.member_id]);
        const amounts = saleAmounts(listing.price, shippingQuote.shippingCents / 100, {
          productCategory: listing.product_category, saleUnit: listing.sale_unit, itemCount: listing.item_count,
        });
        orderId = randomUUID();
        await this.sql.query(`INSERT INTO marketplace_orders
          (id,listing_id,buyer_id,seller_id,bucket_id,bucket_name,seller_account_id,item_cents,shipping_cents,gross_cents,fee_cents,net_cents,
           platform_fee_cents,processing_fee_cents,fee_model,shipping_quote,shipping_details,quantity)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,$17::jsonb,$18)`,
        [orderId,listingId,buyerId,listing.member_id,listing.bucket_id ?? `item-${listingId}`,listing.bucket_name,seller.stripe_account_id,
          amounts.itemCents,amounts.shippingCents,amounts.grossCents,amounts.feeCents,amounts.netCents,
          amounts.platformFeeCents,amounts.processingFeeCents,MARKETPLACE_FEES.model,JSON.stringify(shippingQuote),JSON.stringify(shippingDetails),listing.item_count ?? 1]);
        await this.sql.query("UPDATE listings SET status='reserved' WHERE id=$1", [listingId]);
      }
      await this.sql.query("COMMIT");
    } catch (error) { await this.sql.query("ROLLBACK"); throw error; }
    return this.withOrderLock(orderId, async () => {
      const order = await this.order(orderId);
      if (order.state !== "listed") throw new MarketplaceError("This order has already been processed.");
      const { rows: [age] } = await this.sql.query("SELECT created_at < now() - interval '23 hours' AS old FROM marketplace_orders WHERE id=$1", [order.id]);
      if (!order.checkout_session_id && age?.old) throw new MarketplaceError("This incomplete checkout needs owner review before retrying. No second payment session will be created.");
      const session = order.checkout_session_id
        ? await this.stripe.checkout.sessions.retrieve(order.checkout_session_id)
        : await this.stripe.checkout.sessions.create({
          ...MARKETPLACE_CHECKOUT_OPTIONS,
          mode: "payment", client_reference_id: buyerId,
          metadata: { marketplaceOrderId: order.id },
          payment_intent_data: { transfer_group: order.id, metadata: { marketplaceOrderId: order.id }, shipping: order.shipping_details! },
          // Address is collected before rating and bound to the signed quote.
          // Do not let Checkout change the destination without re-rating.
          line_items: [
            { price_data: { currency: "usd", unit_amount: order.item_cents, product_data: { name: order.bucket_name } }, quantity: 1 },
            { price_data: { currency: "usd", unit_amount: order.shipping_cents, product_data: { name: order.shipping_quote?.estimated ? "Shipping (estimated)" : `Shipping · ${order.shipping_quote?.label ?? "delivery"}` } }, quantity: 1 },
          ],
          success_url: `${origin}/orders?checkout=success`, cancel_url: `${origin}/orders?checkout=canceled`,
        }, { idempotencyKey: `market-checkout:${order.id}` });
      await this.sql.query("UPDATE marketplace_orders SET checkout_session_id=$2 WHERE id=$1", [order.id, session.id]);
      if (!session.url || session.status !== "open") throw new MarketplaceError("Checkout is no longer open. Check your orders to verify or cancel it.");
      return { url: session.url };
    });
  }

  async withOrderLock<T>(id: string, work: () => Promise<T>) {
    await this.sql.query("SELECT pg_advisory_lock(hashtextextended($1,0))", [`market-order:${id}`]);
    try { return await work(); }
    finally { await this.sql.query("SELECT pg_advisory_unlock(hashtextextended($1,0))", [`market-order:${id}`]); }
  }

  async reconcile(id: string) {
    const order = await this.order(id);
    if (!order.checkout_session_id || order.state !== "listed") return;
    const session = await this.stripe.checkout.sessions.retrieve(order.checkout_session_id);
    if (session.metadata?.marketplaceOrderId !== id || session.client_reference_id !== order.buyer_id) {
      throw new MarketplaceError("Checkout does not match this order.");
    }
    if (session.payment_status === "paid" && session.status === "complete") {
      if (session.amount_total !== order.gross_cents || session.currency !== "usd" || session.mode !== "payment") throw new MarketplaceError("Checkout amount or currency does not match.");
      const piId = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id;
      if (!piId) throw new MarketplaceError("Payment has not settled.");
      const intent = await this.stripe.paymentIntents.retrieve(piId);
      if (intent.status !== "succeeded" || intent.amount_received !== order.gross_cents || intent.currency !== "usd" ||
          intent.metadata.marketplaceOrderId !== id) throw new MarketplaceError("Payment has not been verified.");
      const charge = typeof intent.latest_charge === "string" ? intent.latest_charge : intent.latest_charge?.id;
      if (!charge) throw new MarketplaceError("Payment charge is not available.");
      // Shipping address was explicitly collected for this order in Checkout.
      const shipping = session.collected_information?.shipping_details ?? intent.shipping ?? null;
      if (order.shipping_quote && (!shipping?.address?.postal_code ||
          shipping.address.postal_code.slice(0,5) !== order.shipping_quote.postalCode || shipping.address.country !== "US"))
        throw new MarketplaceError("Paid delivery address does not match the shipping quote. Owner review is required; funds will not be released.");
      await this.sql.query("BEGIN");
      try {
        await this.sql.query(`UPDATE marketplace_orders SET state='paid',payment_intent_id=$2,charge_id=$3,shipping_details=$4,paid_at=now() WHERE id=$1 AND state='listed'`,
          [id, piId, charge, JSON.stringify(shipping)]);
        await this.sql.query("UPDATE listings SET status='sold' WHERE id=$1", [order.listing_id]);
        await enqueueMarketplaceEmails(this.sql, id, "paid");
        await this.sql.query("COMMIT");
      } catch (error) { await this.sql.query("ROLLBACK"); throw error; }
    } else if (session.status === "expired") await this.cancelReservation(order);
  }

  private async cancelReservation(order: Order) {
    await this.sql.query("BEGIN");
    try {
      await this.sql.query("UPDATE marketplace_orders SET state='canceled' WHERE id=$1 AND state='listed'", [order.id]);
      await this.sql.query("UPDATE listings SET status='listed' WHERE id=$1 AND status='reserved'", [order.listing_id]);
      await this.sql.query("COMMIT");
    } catch (error) { await this.sql.query("ROLLBACK"); throw error; }
  }

  async act(id: string, actor: string, admin: boolean, action: string, carrier?: string, tracking?: string) {
    await this.withOrderLock(id, async () => {
      let order = await this.order(id);
      mayAct(order, actor, admin, action);
      if (["buying", "review"].includes(order.label_state ?? "") && action !== "verify")
        throw new MarketplaceError("Check the uncertain shipping-label purchase before changing this order or releasing funds.", 409);
      if (action === "verify") { await this.reconcile(id); return; }
      if (action === "cancel") {
        if (!order.checkout_session_id) throw new MarketplaceError("Checkout setup is not finished. Retry checkout before canceling.");
        let session = await this.stripe.checkout.sessions.retrieve(order.checkout_session_id);
        if (session.status === "open") {
          try { session = await this.stripe.checkout.sessions.expire(session.id); }
          catch { await this.reconcile(id); throw new MarketplaceError("Payment may have completed. Refresh this order before canceling."); }
        }
        if (session.status !== "expired") { await this.reconcile(id); throw new MarketplaceError("Paid orders require an owner refund."); }
        await this.cancelReservation(order); return;
      }
      if (action === "ship") {
        if (!carrier?.trim() || !tracking?.trim()) throw new MarketplaceError("Carrier and tracking number are required.", 400);
        await this.sql.query("BEGIN");
        try {
          await this.sql.query("UPDATE marketplace_orders SET state='shipped',carrier=$2,tracking_number=$3,shipped_at=now() WHERE id=$1", [id,carrier.trim(),tracking.trim()]);
          await enqueueMarketplaceEmails(this.sql, id, "shipped");
          await this.sql.query("COMMIT");
        } catch (error) { await this.sql.query("ROLLBACK"); throw error; }
        return;
      }
      if (action === "receive" || action === "confirm_delivery") {
        // One atomic statement: a catalog purchase cannot become delivered
        // without updating its buyer's collection. Non-catalog reseller items
        // have no buckets row and deliberately do not enter the bucket catalog.
        // Only ownership changes on conflict; preserve wishlist, price and memories.
        await this.sql.query("BEGIN");
        try {
          await this.sql.query(`
          WITH delivered AS (
            UPDATE marketplace_orders
            SET state='delivered',delivery_confirmed_by=$2,delivered_at=now()
            WHERE id=$1
            RETURNING buyer_id,bucket_id
          )
          INSERT INTO bucket_states (member_id,bucket_id,owned)
          SELECT d.buyer_id,COALESCE(m.canonical_id,b.id),true
          FROM delivered d JOIN buckets b ON b.id=d.bucket_id
          LEFT JOIN catalog_design_members m ON m.release_id=b.id
          ON CONFLICT (member_id,bucket_id)
          DO UPDATE SET owned=true,updated_at=now()`, [id,actor]);
          await enqueueMarketplaceEmails(this.sql, id, "delivered");
          await this.sql.query("COMMIT");
        } catch (error) { await this.sql.query("ROLLBACK"); throw error; }
        if (action === "confirm_delivery") return;
        order = await this.order(id);
      }
      if (action === "release" || action === "receive") { await this.release(order); return; }
      if (action === "refund") await this.refund(order);
    });
  }

  private async release(order: Order) {
    if (order.state !== "delivered" || !order.charge_id || order.transfer_id) throw new MarketplaceError("Delivery confirmation is required before releasing funds.");
    const charge = await this.stripe.charges.retrieve(order.charge_id);
    if (!charge.paid || charge.refunded || charge.amount_refunded > 0 || charge.disputed || charge.amount !== order.gross_cents) {
      throw new MarketplaceError("A refunded, disputed or unverified payment cannot be released.");
    }
    if (order.net_cents === 0) {
      await this.sql.query("UPDATE marketplace_orders SET state='released',released_at=now() WHERE id=$1", [order.id]);
      return;
    }
    const account = await this.stripe.accounts.retrieve(order.seller_account_id);
    if (account.deleted || !account.payouts_enabled || account.capabilities?.transfers !== "active") throw new MarketplaceError("Seller payout account is not ready.");
    // Recover an already-created transfer after a network/DB failure, including
    // retries after Stripe's idempotency retention window.
    const existing = await this.stripe.transfers.list({ transfer_group: order.id, limit: 100 });
    const previous = existing.data.find(t => t.metadata.marketplaceOrderId === order.id);
    const transfer = previous ?? await this.stripe.transfers.create({
      amount: order.net_cents, currency: "usd", destination: order.seller_account_id,
      source_transaction: order.charge_id, transfer_group: order.id,
      metadata: { marketplaceOrderId: order.id, sellerFeeCents: String(order.fee_cents) },
    }, { idempotencyKey: `market-release:${order.id}` });
    if (transfer.amount !== order.net_cents || transfer.destination !== order.seller_account_id || transfer.reversed ||
        transfer.currency !== "usd" || transfer.source_transaction !== order.charge_id) {
      throw new MarketplaceError("Existing transfer needs owner review.");
    }
    await this.sql.query("UPDATE marketplace_orders SET state='released',transfer_id=$2,released_at=now() WHERE id=$1", [order.id,transfer.id]);
  }

  private async refund(order: Order) {
    if (!order.charge_id || order.transfer_id) throw new MarketplaceError("Only payments not yet released can be refunded here.");
    const charge = await this.stripe.charges.retrieve(order.charge_id);
    if (charge.disputed) throw new MarketplaceError("Resolve this disputed payment in Stripe before refunding.");
    const refunds = await this.stripe.refunds.list({ charge: order.charge_id, limit: 100 });
    const previous = refunds.data.find(refund => refund.metadata?.marketplaceOrderId === order.id);
    const refund = previous ?? await this.stripe.refunds.create({
      charge: order.charge_id, amount: order.gross_cents, metadata: { marketplaceOrderId: order.id },
    }, { idempotencyKey: `market-refund:${order.id}` });
    if (refund.status === "failed" || refund.status === "canceled") throw new MarketplaceError("Stripe refund failed. Review it in Stripe before retrying.");
    await this.sql.query(`UPDATE marketplace_orders SET state=$2,refund_id=$3,refunded_at=CASE WHEN $2='refunded' THEN now() ELSE NULL END WHERE id=$1`,
      [order.id, refund.status === "succeeded" ? "refunded" : "refund_pending", refund.id]);
  }

  async processEvent(event: Stripe.Event) {
    const object = event.data.object as unknown as { id: string; metadata?: Record<string, string>; payment_intent?: string };
    if (event.type.startsWith("checkout.session.") && object.metadata?.marketplaceOrderId) {
      const id = object.metadata.marketplaceOrderId;
      // checkout can finish before the creation request stores its session ID.
      await this.withOrderLock(id, async () => {
        await this.sql.query("UPDATE marketplace_orders SET checkout_session_id=COALESCE(checkout_session_id,$2) WHERE id=$1", [id,object.id]);
        await this.reconcile(id);
      });
    }
    if (["charge.refunded", "charge.dispute.created", "refund.updated", "refund.failed"].includes(event.type)) {
      const chargeId = (event.data.object as unknown as { charge?: string }).charge ?? object.id;
      const { rows } = await this.sql.query("SELECT id FROM marketplace_orders WHERE charge_id=$1", [chargeId]);
      for (const { id } of rows) await this.withOrderLock(id, async () => {
        const charge = await this.stripe.charges.retrieve(chargeId);
        const order = await this.order(id);
        if (charge.disputed) {
          await this.sql.query("UPDATE marketplace_orders SET state='disputed' WHERE id=$1", [id]);
        } else if (charge.refunded) {
          // Dashboard refunds after a release must also recover the transfer.
          if (order.transfer_id) {
            const transfer = await this.stripe.transfers.retrieve(order.transfer_id);
            if (!transfer.reversed) await this.stripe.transfers.createReversal(transfer.id, {}, { idempotencyKey: `market-refund-reversal:${id}` });
          }
          await this.sql.query("UPDATE marketplace_orders SET state='refunded',refunded_at=now() WHERE id=$1", [id]);
        } else if (charge.amount_refunded > 0) {
          await this.sql.query("UPDATE marketplace_orders SET state='partial_refund_review' WHERE id=$1", [id]);
        } else if (event.type === "refund.failed" || (event.type === "refund.updated" &&
            ["failed", "canceled"].includes((event.data.object as Stripe.Refund).status ?? ""))) {
          await this.sql.query("UPDATE marketplace_orders SET state='refund_failed' WHERE id=$1 AND state='refund_pending'", [id]);
        }
      });
    }
  }
}

export async function withMarketplace<T>(work: (service: Marketplace) => Promise<T>) {
  if (!stripeReady()) throw new MarketplaceError("Marketplace payments are not configured yet.", 503);
  const client = await pool.connect();
  try { return await work(new Marketplace(client, getStripeClient())); }
  finally { client.release(); }
}

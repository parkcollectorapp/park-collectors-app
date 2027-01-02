import { randomUUID } from "node:crypto";
import { assertNoDeliveryIssue, recordDeliveryIssue } from "./orderDeliveryIssues";
import { checkoutSelection, bundleAmounts, orderListingIds, type BundleItem } from "./marketplaceBundles";
import type Stripe from "stripe";
import { enqueueMarketplaceEmails } from "./marketplaceEmails";
import { quoteOrderLabel, buyOrderLabel } from "./marketplaceLabels";
import type { LabelAddress, LabelParcel, LabelProvider } from "./easyPostLabels";
import { pool, type PoolClient } from "@workspace/db";
import { getStripeClient, stripeReady } from "../stripeClient";
import { MarketplaceError, mayAct, saleAmounts } from "./marketplacePolicy";
import { MARKETPLACE_FEES } from "@workspace/api-zod/marketplace-policy";
import { SHIPPING_DEADLINE_POLICY } from "@workspace/api-zod/marketplace-policy";
import { assessCancellationFee, reserveCancellationDeductions, settlePayoutDeductions } from "./cancellationFees";
import { MARKETPLACE_CHECKOUT_OPTIONS } from "./checkoutPaymentMethods";
import { verifyShippingQuote, validateDeliveryAddress, assertShippingPaymentMode, applySellerParcel, usZip, type DeliveryAddress, type ShippingQuote } from "./marketplaceShipping";
import { SHIPPING_CONFIG } from "./shippingConfig";
import { logger } from "./logger";
import { createAutomaticSellerReview } from "./sellerReviews";
import {
  PRINTIFY_FULFILLMENT_POLICY, printifyDryRun, printifyFulfillmentEnabled, printifyShopId,
} from "./printify";
import { getPrintifyClient, type PrintifyClient } from "./printifyClient";
import {
  buildPrintifyOrderRequest, ensurePrintifyOrder, getPrintifyOrderRow, getPrintifyProduct,
  isPrintifyClientError, isPrintifyPaymentError, sendPrintifyOrderToProduction,
  snapshotPrintifyOrder, syncPrintifyOrderStatus, updatePrintifyOrder, withPrintifyAppFee,
} from "./printifyFulfillment";

// A small injectable database surface also allows transaction-local temporary
// tables in tests. Production always uses the application's PostgreSQL pool.
type SqlClient = Pick<PoolClient, "query">;
type Order = {
  stock_reserved:boolean;
  bundle_items: BundleItem[]; bundle_discount_cents:number;
  id: string; listing_id: number | null; buyer_id: string | null; buyer_email: string | null; seller_id: string;
  seller_account_id: string; bucket_id: string; bucket_name: string; state: string;
  item_cents: number; shipping_cents: number; gross_cents: number; fee_cents: number; net_cents: number;
  platform_fee_cents: number | null; processing_fee_cents: number | null; fee_model: string | null;
  shipping_quote: ShippingQuote | null; shipping_details: ReturnType<typeof validateDeliveryAddress> | null;
  checkout_session_id: string | null; payment_intent_id: string | null; charge_id: string | null;
  transfer_id: string | null; refund_id: string | null; released_at: Date | null;
  manual_archived_at: Date | null; manual_archived_by: string | null;
  label_state: string | null;
  label_quote: { shipmentId: string; rates: { id: string; cents: number }[] } | null;
  label_shipment_id: string | null; label_rate_id: string | null; label_purchased_at: Date | null;
  postage_cents: number; label_message: string | null;
  fulfillment_policy: string | null; ship_by: Date | null; paid_at: Date | null; shipped_at: Date | null;
  delivered_at: Date | null;
  cancellation_reason: string | null; payout_net_cents: number | null;
};

export class Marketplace {
  constructor(private sql: SqlClient, private stripe: Stripe, private labelProvider?: LabelProvider,
    private printifyClientOverride?: PrintifyClient | null) {}

  /** The injected Printify client (tests), or the env-configured one. */
  private printifyClient(): PrintifyClient | null {
    return this.printifyClientOverride !== undefined ? this.printifyClientOverride : getPrintifyClient();
  }

  private async isPrintifyOrder(id: string): Promise<boolean> {
    return (await getPrintifyOrderRow(this.sql, id)) !== null;
  }

  private async labelPayment(order: { charge_id: string | null; gross_cents: number }) {
    if (!order.charge_id) throw new MarketplaceError("Verified payment is required for a label.", 409);
    const charge = await this.stripe.charges.retrieve(order.charge_id);
    if (!charge.paid || charge.refunded || charge.disputed || charge.amount_refunded > 0 || charge.amount !== order.gross_cents || typeof charge.livemode !== "boolean")
      throw new MarketplaceError("This payment cannot fund a shipping label.", 409);
    return charge.livemode;
  }

  async quoteLabel(id: string, actor: string, admin: boolean, input: { fromAddress: LabelAddress; parcel?: LabelParcel }) {
    return this.withOrderLock(id, async () => {
      const order = await this.order(id);
      if (!admin && actor !== order.seller_id) throw new MarketplaceError("Only the seller or owner can manage shipping labels.", 403);
      this.checkShipmentAllowed(order);
      return quoteOrderLabel(this.sql, id, actor, admin, input, order => this.labelPayment(order), this.labelProvider);
    });
  }

  async buyLabel(id: string, actor: string, admin: boolean, input: { shipmentId: string; rateId: string }) {
    return this.withOrderLock(id, async () => {
      const order = await this.order(id);
      if (!admin && actor !== order.seller_id) throw new MarketplaceError("Only the seller or owner can manage shipping labels.", 403);
      this.checkShipmentAllowed(order);
      return buyOrderLabel(this.sql, id, actor, admin, input, order => this.labelPayment(order), this.labelProvider);
    });
  }

  async order(id: string) {
    const { rows: [order] } = await this.sql.query<Order>("SELECT * FROM marketplace_orders WHERE id=$1", [id]);
    if (!order) throw new MarketplaceError("Order not found.", 404);
    return order;
  }

  async payoutStatus(memberId: string) {
    const shipping = await this.shippingProfile(memberId);
    const { rows: [stored] } = await this.sql.query("SELECT stripe_account_id FROM seller_payout_accounts WHERE member_id=$1", [memberId]);
    if (!stored) return { connected: false, ready: false, checkoutAvailable: stripeReady(), shippingProfileReady: shipping.configured, message: "Connect a Stripe payout account before buyers can purchase your listings." };
    const account = await this.stripe.v2.core.accounts.retrieve(stored.stripe_account_id, {
      include: ["configuration.recipient", "requirements"],
    });
    const balance = account.configuration?.recipient?.capabilities?.stripe_balance;
    const ready = !account.closed && balance?.stripe_transfers?.status === "active" && balance?.payouts?.status === "active";
    return { connected: true, ready: !!ready, checkoutAvailable: stripeReady(), shippingProfileReady: shipping.configured, message: ready ? "Stripe payout account is ready." : "Finish Stripe onboarding and resolve any verification requirements before a sale." };
  }

  async shippingProfile(memberId: string) {
    const { rows: [stored] } = await this.sql.query<{ return_address: LabelAddress | null; parcel: LabelParcel | null }>(
      "SELECT return_address,parcel FROM seller_shipping_profiles WHERE member_id=$1", [memberId],
    );
    return {
      returnAddress: stored?.return_address ?? null,
      parcel: stored?.parcel ?? SHIPPING_CONFIG.defaultParcel,
      configured: Boolean(stored?.return_address && stored?.parcel),
    };
  }

  async saveShippingProfile(memberId: string, input: { returnAddress: LabelAddress; parcel: LabelParcel }) {
    const zip = usZip(input.returnAddress.postalCode);
    const { rows: [mismatch] } = await this.sql.query(`SELECT 1 FROM listings
      WHERE member_id=$1 AND type IN ('sale','both') AND status IN ('listed','reserved')
        AND seller_zip IS NOT NULL AND left(seller_zip,5)<>$2 LIMIT 1`, [memberId, zip]);
    if (mismatch) throw new MarketplaceError("Your return ZIP must match the ship-from ZIP on your active sale listings. Update those listings or use a matching return address.", 409);
    await this.sql.query(`INSERT INTO seller_shipping_profiles(member_id,return_address,parcel,updated_at)
      VALUES($1,$2::jsonb,$3::jsonb,now())
      ON CONFLICT(member_id) DO UPDATE SET return_address=EXCLUDED.return_address,
        parcel=EXCLUDED.parcel,updated_at=now()`,
    [memberId, JSON.stringify(input.returnAddress), JSON.stringify(input.parcel)]);
    await this.sql.query(`UPDATE listings SET seller_zip=$2,
      package_weight_oz=COALESCE(package_weight_oz,$3)
      WHERE member_id=$1 AND seller_zip IS NULL AND id IN (
        SELECT listing_id FROM bucket_announcement_log
        WHERE listing_id IS NOT NULL AND detail IN ('owner_shipping_profile_missing','owner_shipping_profile_invalid')
      )`, [memberId, zip, String(input.parcel.weightOz)]);
    await this.sql.query(`UPDATE bucket_announcement_log SET detail=''
      WHERE listing_id IN (SELECT id FROM listings WHERE member_id=$1 AND seller_zip=$2)
        AND detail IN ('owner_shipping_profile_missing','owner_shipping_profile_invalid')`, [memberId, zip]);
    return this.shippingProfile(memberId);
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

  async checkout(listingId: number, buyerId: string, origin: string, shipping: { quoteToken: string; address: DeliveryAddress; listingIds?:number[]; quantities?:Record<string,number>; bundleToken?:string; size?:string }, guestEmail?: string) {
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
      const selection = await checkoutSelection(this.sql,listingId,buyerId,shipping.listingIds,true,shipping.quantities,shipping.bundleToken);
      const {listing,items,ids}=selection;
      const bundled=items.reduce((sum,item)=>sum+(item.quantity??1),0)>1;
      const feeModel=bundled?"category-bundle-v1":MARKETPLACE_FEES.model;
      if (!listing || listing.type === "trade") throw new MarketplaceError("This listing is not available for purchase.", 404);
      if (listing.review_status !== "approved") throw new MarketplaceError("This listing is awaiting owner approval and cannot be purchased.", 409);
      if (listing.member_id === buyerId) throw new MarketplaceError("You cannot buy your own listing.", 400);
      // Printify-fulfilled listings (the owner's print-on-demand tees):
      // Printify is the shipper, so the seller shipping-profile and
      // return-ZIP gates do not apply to them, and their signed quote is
      // verified against the listing exactly as selected (no seller parcel
      // is applied). Every other gate — approval, own listing, payout
      // account readiness, manual platform payout schedule — applies to
      // these listings exactly as it does to normal listings.
      const isPrintify = listing.fulfillment_type === "printify";
      const printifyProduct = isPrintify ? await getPrintifyProduct(this.sql, ids[0]) : null;
      if (isPrintify && !printifyProduct)
        throw new MarketplaceError("This print-on-demand listing is not fully set up yet. Please try again later.", 409);
      if (!isPrintify && shipping.size)
        throw new MarketplaceError("A size can only be chosen for print-on-demand tees.", 400);
      let quoteListing = listing;
      if (!isPrintify) {
        const sellerShipping = await this.shippingProfile(listing.member_id);
        if (!sellerShipping.configured) throw new MarketplaceError("The seller must save a return address and package details before checkout.", 409);
        if (usZip(sellerShipping.returnAddress!.postalCode) !== usZip(listing.seller_zip ?? ""))
          throw new MarketplaceError("The seller’s saved return ZIP does not match this listing’s ship-from ZIP. The seller must update shipping details before checkout.", 409);
        quoteListing = applySellerParcel(listing, selection.rows, sellerShipping.parcel, shipping.quantities);
      }
      const shippingQuote = verifyShippingQuote(shipping.quoteToken, quoteListing, buyerId);
      if (isPrintify && (!shipping.size || shippingQuote.variantSize !== shipping.size))
        throw new MarketplaceError("Choose a size and calculate shipping again so the size is locked to this order.", 409);
      assertShippingPaymentMode(shippingQuote, testMode);
      const shippingDetails = validateDeliveryAddress(shipping.address, shippingQuote);
      const buyerProfileId = guestEmail ? null : buyerId;
      const normalizedGuestEmail = guestEmail?.trim().toLowerCase() ?? null;
      const { rows: [existing] } = guestEmail
        ? await this.sql.query("SELECT id FROM marketplace_orders WHERE listing_id=$1 AND buyer_id IS NULL AND lower(buyer_email)=lower($2) AND state='listed'", [ids[0], normalizedGuestEmail])
        : await this.sql.query("SELECT id FROM marketplace_orders WHERE listing_id=$1 AND buyer_id=$2 AND state='listed'", [ids[0], buyerId]);
      if (existing) {
          const oldOrder = await this.order(existing.id);
          // jsonb key order is not stable; compare address fields explicitly.
          const prior = oldOrder.shipping_details;
          const sameAddress = prior?.name === shippingDetails.name && Object.entries(shippingDetails.address)
            .every(([key, value]) => ((prior.address as unknown as Record<string, unknown>)?.[key] ?? "") === (value ?? ""));
          const oldQuantities=oldOrder.bundle_items?.length ? oldOrder.bundle_items.map(item=>item.quantity??1) : [1];
          const oldLines=(oldOrder.bundle_items??[]).map(item=>({listingId:item.listingId,amountCents:item.amountCents,quantity:item.quantity??1}));
          const expectedLines=items.map(item=>({listingId:item.listingId,amountCents:item.amountCents,quantity:item.quantity??1}));
          if (JSON.stringify(oldQuantities)!==JSON.stringify(items.map(item=>item.quantity??1)) ||
              (Boolean(shipping.bundleToken) || Boolean(oldOrder.bundle_items?.length)) && JSON.stringify(oldLines)!==JSON.stringify(expectedLines) ||
              JSON.stringify(orderListingIds(oldOrder))!==JSON.stringify(ids) || oldOrder.fee_model !== feeModel || oldOrder.shipping_quote?.postalCode !== shippingQuote.postalCode ||
              oldOrder.shipping_quote?.variantSize !== shippingQuote.variantSize ||
              oldOrder.shipping_cents !== shippingQuote.shippingCents || oldOrder.item_cents !== Math.round(Number(listing.price)*100) || !sameAddress)
            throw new MarketplaceError("An existing checkout uses a different quote or address. Cancel that unpaid reservation in My orders before starting a new one.");
          orderId = existing.id;
      } else {
        for (const row of selection.rows) {
          const wanted=items.find(item=>item.listingId===row.id)!.quantity??1;
          if (row.status!=="listed" || row.quantity_available<wanted)
            throw new MarketplaceError("The requested quantity is reserved or sold and is no longer available. Refresh the listing and choose a smaller quantity.",409);
        }
        const payout = await this.payoutStatus(listing.member_id);
        if (!payout.ready) throw new MarketplaceError("The seller must finish Stripe payout onboarding before this listing can be purchased.");
        const { rows: [seller] } = await this.sql.query("SELECT stripe_account_id FROM seller_payout_accounts WHERE member_id=$1", [listing.member_id]);
        const baseAmounts = bundled ? bundleAmounts(items,shippingQuote.shippingCents) : {...saleAmounts(listing.price, shippingQuote.shippingCents / 100, {
          productCategory: listing.product_category, saleUnit: listing.sale_unit, itemCount: listing.item_count,
        }),bundleDiscountCents:0};
        // Printify-fulfilled orders keep an extra $1.00 per shirt for the
        // app, folded into the platform fee before the order row is
        // written, so the recorded breakdown and the purchase-time
        // payout both carry it. The quantity is the shirt count the
        // Printify snapshot below produces. Seller-shipped orders use
        // baseAmounts untouched.
        const printifyQuantity = items.find(item=>item.listingId===ids[0])?.quantity ?? 1;
        const amounts = isPrintify ? withPrintifyAppFee(baseAmounts, printifyQuantity) : baseAmounts;
        orderId = randomUUID();
        await this.sql.query(`INSERT INTO marketplace_orders
          (id,listing_id,buyer_id,buyer_email,seller_id,bucket_id,bucket_name,seller_account_id,item_cents,shipping_cents,gross_cents,fee_cents,net_cents,
           platform_fee_cents,processing_fee_cents,fee_model,shipping_quote,shipping_details,quantity,fulfillment_policy,bundle_items,bundle_discount_cents,stock_reserved)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::jsonb,$18::jsonb,$19,$20,$21::jsonb,$22,true)`,
        [orderId,ids[0],buyerProfileId,normalizedGuestEmail,listing.member_id,listing.bucket_id ?? `item-${listingId}`,listing.bucket_name,seller.stripe_account_id,
          amounts.itemCents,amounts.shippingCents,amounts.grossCents,amounts.feeCents,amounts.netCents,
          amounts.platformFeeCents,amounts.processingFeeCents,feeModel,JSON.stringify(shippingQuote),JSON.stringify(shippingDetails),
          items.reduce((sum,item)=>sum+(item.itemCount??1)*(item.quantity??1),0),
          isPrintify ? PRINTIFY_FULFILLMENT_POLICY : SHIPPING_DEADLINE_POLICY.version,
          JSON.stringify(items),amounts.bundleDiscountCents]);
        // Printify orders carry their own fulfillment policy so the
        // ship-by deadline, deadline-restore and unshipped-sale
        // cancellation-fee logic (all keyed to the ship-five-days policy)
        // never applies to them; ship_by stays NULL for the same reason.
        if (isPrintify) await snapshotPrintifyOrder(this.sql, { orderId, listingId: ids[0], size: shipping.size!,
          quantity: printifyQuantity });
        for (const item of items) await this.sql.query(`UPDATE listings SET quantity_available=quantity_available-$2,
          status=CASE WHEN quantity_available=$2 THEN 'reserved' ELSE 'listed' END,
          inventory_version=inventory_version+1 WHERE id=$1`,[item.listingId,item.quantity??1]);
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
          mode: "payment", client_reference_id: order.buyer_id ?? `guest:${order.id}`,
          ...(order.buyer_id ? {} : { customer_email: order.buyer_email ?? undefined, customer_creation: "always" as const }),
          metadata: { marketplaceOrderId: order.id },
          payment_intent_data: { transfer_group: order.id, metadata: { marketplaceOrderId: order.id }, shipping: order.shipping_details! },
          // Address is collected before rating and bound to the signed quote.
          // Do not let Checkout change the destination without re-rating.
          line_items: [
            ...(order.bundle_items?.length ? order.bundle_items.map(item=>({
              price_data:{currency:"usd",unit_amount:item.amountCents,product_data:{name:item.title}},quantity:item.quantity??1,
            })) : [{ price_data: { currency: "usd", unit_amount: order.item_cents, product_data: { name: order.bucket_name } }, quantity: 1 }]),
            { price_data: { currency: "usd", unit_amount: order.shipping_cents, product_data: { name: order.shipping_quote?.estimated ? "Shipping (estimated)" : `Shipping · ${order.shipping_quote?.label ?? "delivery"}` } }, quantity: 1 },
          ],
          success_url: `${origin}${order.buyer_id ? "/orders?checkout=success" : "/guest-order?checkout=success"}`,
          cancel_url: `${origin}${order.buyer_id ? "/orders?checkout=canceled" : "/listings?checkout=canceled"}`,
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

  async runAutomaticDeliveryReleases() {
    const { rows: candidates } = await this.sql.query<{ id: string }>(`
      SELECT o.id FROM marketplace_orders o
      WHERE o.state='delivered'
        AND o.delivered_at <= now() - interval '24 hours'
        AND o.paid_at IS NOT NULL AND o.charge_id IS NOT NULL
        AND o.transfer_id IS NULL AND o.refund_id IS NULL
        AND o.cancellation_reason IS NULL AND o.manual_archived_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM order_delivery_issues i WHERE i.order_id=o.id)
      ORDER BY o.delivered_at ASC
      LIMIT 100`);
    const result = { eligible: candidates.length, released: 0, feedbackAdded: 0, failed: 0 };
    for (const { id } of candidates) {
      try {
        await this.withOrderLock(id, async () => {
          const order = await this.order(id);
          const oldEnough = order.delivered_at &&
            Date.now() - new Date(order.delivered_at).getTime() >= 24 * 60 * 60 * 1000;
          if (order.state !== "delivered" || !oldEnough || !order.paid_at || !order.charge_id ||
              order.transfer_id || order.refund_id || order.cancellation_reason || order.manual_archived_at) return;
          const { rows: issues } = await this.sql.query("SELECT 1 FROM order_delivery_issues WHERE order_id=$1 LIMIT 1", [id]);
          if (issues.length) return;
          await this.release(order);
          result.released++;
        });
      } catch (error) {
        result.failed++;
        logger.warn({ orderId: id, err: error }, "Automatic marketplace payout failed; it will be retried on a later run");
      }
    }
    const { rows: reviewCandidates } = await this.sql.query<{ id: string }>(`
      SELECT o.id FROM marketplace_orders o
      WHERE o.state='released' AND o.released_at IS NOT NULL
        AND o.paid_at IS NOT NULL AND o.charge_id IS NOT NULL
        AND o.delivered_at <= now() - interval '24 hours'
        AND o.refund_id IS NULL AND o.manual_archived_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM order_delivery_issues i WHERE i.order_id=o.id)
        AND NOT EXISTS (SELECT 1 FROM seller_reviews r WHERE r.order_id=o.id)
      ORDER BY o.delivered_at ASC
      LIMIT 100`);
    for (const { id } of reviewCandidates) {
      try {
        await this.withOrderLock(id, async () => {
          if (await createAutomaticSellerReview(this.sql, id)) result.feedbackAdded++;
        });
      } catch (error) {
        result.failed++;
        logger.warn({ orderId: id, err: error }, "Automatic marketplace feedback failed; it will be retried on a later run");
      }
    }
    // Printify orders ride the same 15-minute sweep (no new cron):
    // 1. Paid orders whose fulfillment or purchase-time payout is
    //    incomplete are resumed — every step is idempotent.
    // 2. Orders Printify has accepted get their status/tracking mirrored
    //    onto the app order for buyer tracking.
    // payment_required orders are deliberately NOT retried: they need the
    // owner to fix Printify billing first. They are counted here (and in
    // the owner daily report inputs) so they can never sit silently.
    const printify = { retried: 0, released: 0, synced: 0, paymentRequired: 0, failed: 0 };
    const { rows: printifyRetries } = await this.sql.query<{ id: string }>(`
      SELECT o.id FROM marketplace_orders o JOIN printify_orders p ON p.order_id=o.id
      WHERE o.state='paid' AND o.paid_at IS NOT NULL AND o.charge_id IS NOT NULL
        AND o.transfer_id IS NULL AND o.refund_id IS NULL
        AND o.cancellation_reason IS NULL AND o.manual_archived_at IS NULL
        AND (p.status IN ('creating','on_hold','in_production')
             OR (p.status='failed' AND p.attempts<5))
      ORDER BY p.updated_at ASC
      LIMIT 100`);
    for (const { id } of printifyRetries) {
      try {
        await this.withOrderLock(id, async () => {
          printify.retried++;
          await this.fulfillPrintifyOrder(id);
          if ((await this.order(id)).transfer_id) printify.released++;
        });
      } catch (error) {
        printify.failed++;
        logger.warn({ orderId: id, err: error }, "Automatic Printify fulfillment retry failed; it will be retried on a later run");
      }
    }
    const { rows: printifySyncs } = await this.sql.query<{ id: string }>(`
      SELECT o.id FROM marketplace_orders o JOIN printify_orders p ON p.order_id=o.id
      WHERE p.printify_order_id IS NOT NULL
        AND p.status NOT IN ('delivered','canceled')
        AND o.state IN ('paid','released','shipped','delivered')
      ORDER BY p.updated_at ASC
      LIMIT 100`);
    for (const { id } of printifySyncs) {
      try {
        await this.withOrderLock(id, async () => {
          if (await this.syncPrintifyOrder(id)) printify.synced++;
        });
      } catch (error) {
        printify.failed++;
        logger.warn({ orderId: id, err: error }, "Automatic Printify status sync failed; it will be retried on a later run");
      }
    }
    const { rows: [printifyHeld] } = await this.sql.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM printify_orders WHERE status='payment_required'");
    printify.paymentRequired = printifyHeld?.n ?? 0;
    return { ...result, printify };
  }

  async reconcile(id: string) {
    const order = await this.order(id);
    if (!order.checkout_session_id) return;
    if (order.state !== "listed") {
      if (order.state === "paid") {
        // Re-entry (webhook retry, verify action): Printify orders resume
        // fulfillment; both paths are idempotent.
        if (await this.isPrintifyOrder(id)) await this.fulfillPrintifyOrder(id);
        else await this.autoPurchaseLabel(id);
      }
      return;
    }
    const session = await this.stripe.checkout.sessions.retrieve(order.checkout_session_id);
    if (session.metadata?.marketplaceOrderId !== id ||
        session.client_reference_id !== (order.buyer_id ?? `guest:${order.id}`)) {
      throw new MarketplaceError("Checkout does not match this order.");
    }
    if (session.payment_status === "paid" && session.status === "complete") {
      const guestEmail = order.buyer_id === null
        ? (session.customer_details?.email ?? session.customer_email ?? order.buyer_email)
        : null;
      if (order.buyer_id === null && !guestEmail?.trim())
        throw new MarketplaceError("The checkout email was not returned. Contact the app owner before changing this order.");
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
      const quoteCountry = order.shipping_quote?.country ?? "US";
      const paidPostal = shipping?.address?.postal_code
        ? (quoteCountry === "US"
          ? shipping.address.postal_code.slice(0, 5)
          : shipping.address.postal_code.trim().toUpperCase().replace(/\s+/g, " "))
        : null;
      if (order.shipping_quote && (!paidPostal ||
          paidPostal !== order.shipping_quote.postalCode || shipping?.address?.country !== quoteCountry))
        throw new MarketplaceError("Paid delivery address does not match the shipping quote. Owner review is required; funds will not be released.");
      await this.sql.query("BEGIN");
      try {
        await this.sql.query(`UPDATE marketplace_orders SET state='paid',payment_intent_id=$2,charge_id=$3,shipping_details=$4,paid_at=now(),
          buyer_email=CASE WHEN buyer_id IS NULL THEN lower($7) ELSE buyer_email END,
          ship_by=CASE WHEN fulfillment_policy=$5 THEN now()+make_interval(hours => $6) ELSE NULL END WHERE id=$1 AND state='listed'`,
          [id, piId, charge, JSON.stringify(shipping),SHIPPING_DEADLINE_POLICY.version,SHIPPING_DEADLINE_POLICY.hours,guestEmail?.trim().toLowerCase() ?? null]);
        await this.sql.query("SELECT id FROM listings WHERE id=ANY($1::int[]) ORDER BY id FOR UPDATE",[orderListingIds(order)]);
        await this.sql.query(`UPDATE listings SET
          status=CASE WHEN $2 AND quantity_available>0 THEN 'listed' ELSE 'sold' END,
          quantity_available=CASE WHEN $2 THEN quantity_available ELSE 0 END,
          inventory_version=inventory_version+1 WHERE id=ANY($1::int[])`, [orderListingIds(order),order.stock_reserved]);
        await enqueueMarketplaceEmails(this.sql, id, "paid");
        await this.sql.query("COMMIT");
      } catch (error) { await this.sql.query("ROLLBACK"); throw error; }
      // The fulfillment seam: Printify orders are printed/shipped by
      // Printify and pay the seller out at purchase; every other order
      // continues to the automatic EasyPost label purchase, unchanged.
      if (await this.isPrintifyOrder(id)) await this.fulfillPrintifyOrder(id);
      else await this.autoPurchaseLabel(id);
    } else if (session.status === "expired") await this.cancelReservation(order);
  }

  private async autoPurchaseLabel(id: string) {
    const order = await this.order(id);
    if (order.state !== "paid" || order.label_purchased_at ||
        ["buying", "review", "quoted", "purchased", "needs_action"].includes(order.label_state ?? "")) return;
    try {
      const profile = await this.shippingProfile(order.seller_id);
      if (!profile.configured || !profile.returnAddress) {
        await this.sql.query(`UPDATE marketplace_orders SET label_state='needs_action',
          label_message='Automatic label not created: seller shipping details are missing.' WHERE id=$1 AND label_purchased_at IS NULL`, [id]);
        return;
      }
      const quote = await quoteOrderLabel(this.sql, id, order.seller_id, false, {
        fromAddress: profile.returnAddress,
        parcel: order.shipping_quote?.parcel ?? profile.parcel,
      }, value => this.labelPayment(value), this.labelProvider);
      const cheapest = quote.rates[0];
      if (!cheapest || cheapest.cents > order.net_cents) {
        await this.sql.query(`UPDATE marketplace_orders SET label_state='needs_action',
          label_message='Automatic label not created: postage exceeds the seller’s remaining proceeds.' WHERE id=$1 AND label_purchased_at IS NULL`, [id]);
        return;
      }
      await buyOrderLabel(this.sql, id, order.seller_id, false, {
        shipmentId: quote.shipmentId, rateId: cheapest.id,
      }, value => this.labelPayment(value), this.labelProvider);
    } catch (error) {
      const message = error instanceof MarketplaceError ? error.message : "Automatic label purchase needs seller or owner review.";
      await this.sql.query(`UPDATE marketplace_orders SET label_state='needs_action',label_message=$2
        WHERE id=$1 AND label_purchased_at IS NULL AND coalesce(label_state,'') NOT IN ('buying','review','quoted','purchased')`, [id, message]);
    }
  }

  /**
   * Printify fulfillment for a paid print-on-demand order, in the owner's
   * chosen order: Printify first, release second. If Printify fails, no
   * money moves; if the release fails after Printify succeeded, the buyer
   * still gets the shirt and the auto-release sweep retries the payout.
   * Safe to call repeatedly (webhook retries, verify action, sweep): order
   * creation is adopted via external_id, and the release reuses the
   * transfer-recovery machinery, so neither can double-fire. Callers hold
   * the per-order advisory lock (reconcile's callers do).
   */
  async fulfillPrintifyOrder(id: string) {
    const order = await this.order(id);
    const row = await getPrintifyOrderRow(this.sql, id);
    if (!row || order.state !== "paid" || order.fulfillment_policy !== PRINTIFY_FULFILLMENT_POLICY) return;
    if (["canceled", "delivered"].includes(row.status)) return;
    if (order.transfer_id) { await this.syncPrintifyOrder(id); return; }
    const product = order.listing_id ? await getPrintifyProduct(this.sql, order.listing_id) : null;
    if (!product) {
      await updatePrintifyOrder(this.sql, id, { status: "failed",
        lastError: "Printify product mapping is missing for this listing; the seed step must be re-run." });
      return;
    }
    if (!printifyFulfillmentEnabled()) {
      await updatePrintifyOrder(this.sql, id, { status: "on_hold",
        lastError: "Printify fulfillment is paused by the owner (PRINTIFY_FULFILLMENT_ENABLED=false). No order was placed and no payout was released." });
      return;
    }
    let email = order.buyer_email;
    let phone: string | null = null;
    if (order.buyer_id) {
      const { rows: [profile] } = await this.sql.query<{ email: string; phone: string | null }>(
        "SELECT email,phone FROM collector_profiles WHERE id=$1", [order.buyer_id]);
      email = email ?? profile?.email ?? null;
      phone = profile?.phone ?? null;
    }
    if (!email) {
      await updatePrintifyOrder(this.sql, id, { status: "failed",
        lastError: "The buyer's email is missing, so Printify cannot send shipment updates." });
      return;
    }
    let request;
    try {
      request = buildPrintifyOrderRequest({ order, product, variantId: row.variant_id, quantity: row.quantity, email, phone });
    } catch (error) {
      await updatePrintifyOrder(this.sql, id, { status: "failed",
        lastError: error instanceof Error ? error.message : "Printify order could not be prepared." });
      return;
    }
    if (printifyDryRun()) {
      await updatePrintifyOrder(this.sql, id, { status: "in_production",
        lastError: `DRY RUN — no Printify order was placed. Payload: ${JSON.stringify(request)}`.slice(0, 2000) });
      logger.info({ orderId: id }, "Printify dry run recorded; releasing payout without placing an order");
      await this.releasePrintifyFunds(await this.order(id));
      return;
    }
    const client = this.printifyClient();
    const shopId = printifyShopId() ?? product.shop_id;
    if (!client) {
      await updatePrintifyOrder(this.sql, id, { status: "on_hold",
        lastError: "Printify is not configured (PRINTIFY_API_TOKEN is missing), so no order was placed and no payout was released." });
      return;
    }
    try {
      const ensured = await ensurePrintifyOrder(client, shopId, this.sql, row, request);
      const sent = await sendPrintifyOrderToProduction(client, shopId, ensured.printifyOrderId);
      if (sent.kind === "payment_required") {
        await updatePrintifyOrder(this.sql, id, { status: "payment_required",
          lastError: "Printify is holding this order unpaid: add a payment method or balance in Printify billing, then re-run fulfillment (order verify or the payout sweep). The payout was NOT released." });
        logger.warn({ orderId: id, printifyOrderId: ensured.printifyOrderId },
          "Printify order is waiting on Printify billing; payout held");
        return;
      }
      await updatePrintifyOrder(this.sql, id, { status: sent.status, lastError: null });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Printify request failed.";
      if (isPrintifyPaymentError(error)) {
        await updatePrintifyOrder(this.sql, id, { status: "payment_required", lastError: message });
      } else if (isPrintifyClientError(error)) {
        await updatePrintifyOrder(this.sql, id, { status: "failed", lastError: message });
      } else {
        // Network/5xx: keep the current status so the sweep retries, and
        // hold the payout until Printify confirms.
        await updatePrintifyOrder(this.sql, id, { lastError: message });
      }
      logger.warn({ orderId: id, err: error }, "Printify fulfillment step failed; payout held for retry or owner review");
      return;
    }
    // Best-effort tracking mirror; a sync failure must not block the payout.
    try { await this.syncPrintifyOrder(id); }
    catch (error) { logger.warn({ orderId: id, err: error }, "Printify status sync failed after production send"); }
    await this.releasePrintifyFunds(await this.order(id));
  }

  /** Mirror one Printify order's status/tracking onto the app order. */
  async syncPrintifyOrder(id: string): Promise<string | null> {
    const client = this.printifyClient();
    const shopId = printifyShopId();
    if (!client || !shopId) return null;
    return syncPrintifyOrderStatus(this.sql, client, shopId, id);
  }

  /** Release a Printify order's payout at purchase time (seller lock held
   * exactly as in the delivery-based release path). */
  private async releasePrintifyFunds(order: Order) {
    if (order.state !== "paid" || order.transfer_id) return;
    const key = `market-debt:${order.seller_id}`;
    await this.sql.query("SELECT pg_advisory_lock(hashtextextended($1,0))", [key]);
    try { await this.releaseWithSellerLock(await this.order(order.id), { atPurchase: true }); }
    finally { await this.sql.query("SELECT pg_advisory_unlock(hashtextextended($1,0))", [key]); }
  }

  private async cancelReservation(order: Order) {
    await this.sql.query("BEGIN");
    try {
      const canceled=await this.sql.query("UPDATE marketplace_orders SET state='canceled' WHERE id=$1 AND state='listed' RETURNING id", [order.id]);
      if (canceled.rowCount) {
        if (order.stock_reserved) {
          for (const item of order.bundle_items) await this.sql.query(`UPDATE listings SET quantity_available=quantity_available+$2,
            status='listed',inventory_version=inventory_version+1 WHERE id=$1 AND status IN('listed','reserved','sold')`,
          [item.listingId,item.quantity??1]);
        } else await this.sql.query("UPDATE listings SET status='listed' WHERE id=ANY($1::int[]) AND status='reserved'", [orderListingIds(order)]);
      }
      await this.sql.query("COMMIT");
    } catch (error) { await this.sql.query("ROLLBACK"); throw error; }
  }

  /** Expire an unpaid Checkout session before changing a listing's price. */
  async expirePendingCheckoutForListingPriceChange(id: string) {
    await this.withOrderLock(id, async () => {
      const order = await this.order(id);
      if (order.state !== "listed") return;
      if (order.checkout_session_id) {
        let session = await this.stripe.checkout.sessions.retrieve(order.checkout_session_id);
        if (session.status === "complete") {
          if (session.payment_status !== "paid")
            throw new MarketplaceError("Checkout completed but payment is not confirmed; owner review is required.");
          await this.reconcile(id);
          return;
        }
        if (session.status === "open")
          session = await this.stripe.checkout.sessions.expire(session.id);
        if (session.status !== "expired")
          throw new MarketplaceError("The old checkout could not be safely expired; the listing price was not changed.");
      }
      await this.cancelReservation(order);
    });
  }

  async act(id: string, actor: string, admin: boolean, action: string, carrier?: string, tracking?: string,
    issue?: { issueCategory?: string; issueDetails?: string; extensionDays?: number }, guestBuyer = false) {
    await this.withOrderLock(id, async () => {
      let order = await this.order(id);
      if (action === "archive_external") {
        if (guestBuyer || !admin) throw new MarketplaceError("Owner access is required to archive an externally completed order.", 403);
        if (!order.paid_at || !order.charge_id || !["paid", "shipped", "delivered"].includes(order.state) ||
            order.refund_id || order.transfer_id || order.released_at) {
          throw new MarketplaceError("Only a paid, unreleased order with no recorded Stripe transfer can be manually archived.", 409);
        }
        if (["buying", "review"].includes(order.label_state ?? "")) {
          throw new MarketplaceError("Check the uncertain shipping-label purchase before archiving this order.", 409);
        }
        await assertNoDeliveryIssue(this.sql,id);
        await this.sql.query(`UPDATE marketplace_orders
          SET manual_archived_at=coalesce(manual_archived_at,now()),
              manual_archived_by=coalesce(manual_archived_by,$2)
          WHERE id=$1`, [id,actor]);
        return;
      }
      if (action === "restore_external_archive") {
        if (guestBuyer || !admin) throw new MarketplaceError("Owner access is required to restore this order.", 403);
        await this.sql.query("UPDATE marketplace_orders SET manual_archived_at=NULL,manual_archived_by=NULL WHERE id=$1", [id]);
        return;
      }
      if (action === "restore_deadline") {
        if (guestBuyer || !admin) throw new MarketplaceError("Owner access is required to keep this order active.", 403);
        await this.restoreExpiredOrder(order, issue?.extensionDays);
        return;
      }
      if (guestBuyer) {
        if (order.buyer_id !== null || !["receive", "confirm_delivery", "report_issue"].includes(action))
          throw new MarketplaceError("This guest order action is not available.", 403);
        if (!order.paid_at || !order.charge_id || !["paid", "shipped", "delivered"].includes(order.state))
          throw new MarketplaceError("A verified paid guest order is required before accepting delivery.", 409);
      } else {
        mayAct({ buyer_id: order.buyer_id, seller_id: order.seller_id, state: order.state }, actor, admin, action);
      }
      if (action === "report_issue" || action === "resolve_issue") {
        if (!order.paid_at || !order.charge_id) throw new MarketplaceError("A verified paid order is required.",409);
        await recordDeliveryIssue(this.sql,id,guestBuyer ? null : actor,action,issue);
        return;
      }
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
        this.checkShipmentAllowed(order);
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
        await assertNoDeliveryIssue(this.sql,id);
        if (!order.paid_at || !order.charge_id) throw new MarketplaceError("A verified paid order is required before accepting delivery.",409);
        // A payout failure must not strand a buyer behind an owner-only retry.
        // Preserve the original delivery timestamp/collection/email on retry.
        if (order.state === "delivered" && action === "receive") {
          // A buyer accepting an owner-confirmed delivery is a distinct fact.
          // Preserve delivery time, ownership and emails on this retry path.
          await this.sql.query("UPDATE marketplace_orders SET delivery_confirmed_by=$2 WHERE id=$1 AND state='delivered'", [id, actor]);
          await this.release(order); return;
        }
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
            RETURNING buyer_id,bucket_id,bundle_items
          ), acquired AS (
            SELECT d.buyer_id,d.bucket_id FROM delivered d WHERE d.buyer_id IS NOT NULL AND jsonb_array_length(d.bundle_items)=0
            UNION ALL
            SELECT d.buyer_id,item->>'bucketId' FROM delivered d,
              jsonb_array_elements(d.bundle_items) item
              WHERE d.buyer_id IS NOT NULL
          )
          INSERT INTO bucket_states (member_id,bucket_id,owned)
          SELECT DISTINCT d.buyer_id,COALESCE(m.canonical_id,b.id),true
          FROM acquired d JOIN buckets b ON b.id=d.bucket_id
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

  private checkShipmentAllowed(order: Order) {
    if (order.fulfillment_policy === PRINTIFY_FULFILLMENT_POLICY) {
      // Printify prints and ships these orders; there is no seller label to
      // quote or buy and no manual "mark shipped" step. Tracking arrives
      // via the Printify status sync instead.
      throw new MarketplaceError("This order is fulfilled by Printify.", 409);
    }
    if (order.cancellation_reason) {
      throw new MarketplaceError("This order is flagged for cancellation or refund review. The owner must verify its Stripe status before shipment.", 409);
    }
  }

  private async restoreExpiredOrder(order: Order, extensionDays?: number) {
    if (!Number.isInteger(extensionDays) || extensionDays! < 1 || extensionDays! > 30)
      throw new MarketplaceError("Choose a shipping extension from 1 to 30 days.", 400);
    if (order.fulfillment_policy !== SHIPPING_DEADLINE_POLICY.version ||
        order.state !== "paid" || !order.paid_at || !order.charge_id || order.shipped_at ||
        order.cancellation_reason !== "shipping_deadline" || order.refund_id ||
        order.transfer_id || order.payout_net_cents != null) {
      throw new MarketplaceError("This order is no longer eligible for a deadline extension. Review its current payment and shipment status.", 409);
    }
    const charge = await this.stripe.charges.retrieve(order.charge_id);
    if (!charge.paid || charge.refunded || charge.disputed ||
        charge.amount_refunded > 0 || charge.amount !== order.gross_cents) {
      throw new MarketplaceError("Stripe does not show an untouched paid charge. The order was not restored; review the payment in Stripe.", 409);
    }
    const refunds = await this.stripe.refunds.list({ charge: order.charge_id, limit: 100 });
    const activeRefund = refunds.data.find(refund => !["failed", "canceled"].includes(refund.status ?? ""));
    if (activeRefund) {
      throw new MarketplaceError("Stripe shows a refund that is pending or complete. The order was not restored; review that refund before taking action.", 409);
    }
    const { rows: [restored] } = await this.sql.query(`UPDATE marketplace_orders
      SET state='paid',ship_by=now()+($2::int * interval '1 day'),
          cancellation_reason=NULL,deadline_retry_at=NULL,deadline_error=NULL
      WHERE id=$1 AND state='paid' AND fulfillment_policy=$3
        AND paid_at IS NOT NULL AND shipped_at IS NULL
        AND cancellation_reason='shipping_deadline'
        AND refund_id IS NULL AND transfer_id IS NULL AND payout_net_cents IS NULL
      RETURNING id`,
    [order.id, extensionDays, SHIPPING_DEADLINE_POLICY.version]);
    if (!restored) throw new MarketplaceError("The order changed while it was being checked. Refresh before retrying.", 409);
  }

  private async release(order: Order) {
    const key = `market-debt:${order.seller_id}`;
    await this.sql.query("SELECT pg_advisory_lock(hashtextextended($1,0))", [key]);
    try { await this.releaseWithSellerLock(order); }
    finally { await this.sql.query("SELECT pg_advisory_unlock(hashtextextended($1,0))", [key]); }
  }

  private async releaseWithSellerLock(order: Order, options: { atPurchase?: boolean } = {}) {
    if (options.atPurchase) {
      // Printify orders only, at purchase time (the owner's explicit
      // instruction for the two tee listings): the state gate is 'paid'
      // instead of 'delivered', there is no delivery to have an issue with
      // yet, and a refunded/canceled order must never pay out. Everything
      // after this gate — charge verification, transfer recovery,
      // cancellation-fee deductions, settlement — is the identical code
      // path the delivery-based release uses.
      if (order.fulfillment_policy !== PRINTIFY_FULFILLMENT_POLICY ||
          order.state !== "paid" || !order.charge_id || order.transfer_id ||
          order.refund_id || order.cancellation_reason)
        throw new MarketplaceError("This print-on-demand order is not ready for its purchase-time payout.");
    } else {
      await assertNoDeliveryIssue(this.sql,order.id);
      if (order.state !== "delivered" || !order.charge_id || order.transfer_id) throw new MarketplaceError("Delivery confirmation is required before releasing funds.");
    }
    const charge = await this.stripe.charges.retrieve(order.charge_id);
    if (!charge.paid || charge.refunded || charge.amount_refunded > 0 || charge.disputed || charge.amount !== order.gross_cents) {
      throw new MarketplaceError("A refunded, disputed or unverified payment cannot be released.");
    }
    if (order.net_cents === 0) {
      await reserveCancellationDeductions(this.sql, order.id);
      await settlePayoutDeductions(this.sql, order.id, null);
      return;
    }
    const account = await this.stripe.accounts.retrieve(order.seller_account_id);
    if (account.deleted || !account.payouts_enabled || account.capabilities?.transfers !== "active") throw new MarketplaceError("Seller payout account is not ready.");
    // Recover an already-created transfer after a network/DB failure, including
    // retries after Stripe's idempotency retention window.
    const existing = await this.stripe.transfers.list({ transfer_group: order.id, limit: 100 });
    const previous = existing.data.find(t => t.metadata.marketplaceOrderId === order.id);
    if (previous && (previous.reversed || previous.currency !== "usd" ||
        previous.destination !== order.seller_account_id || previous.source_transaction !== order.charge_id))
      throw new MarketplaceError("Existing transfer needs owner review.");
    const payoutCents = await reserveCancellationDeductions(this.sql, order.id, previous?.amount);
    if (previous && previous.amount !== payoutCents) throw new MarketplaceError("Existing transfer needs owner review.");
    if (payoutCents === 0) {
      await settlePayoutDeductions(this.sql, order.id, null);
      return;
    }
    const transfer = previous ?? await this.stripe.transfers.create({
      amount: payoutCents, currency: "usd", destination: order.seller_account_id,
      source_transaction: order.charge_id, transfer_group: order.id,
      metadata: { marketplaceOrderId: order.id, sellerFeeCents: String(order.fee_cents) },
    }, { idempotencyKey: `market-release:${order.id}` });
    if (transfer.amount !== payoutCents || transfer.destination !== order.seller_account_id || transfer.reversed ||
        transfer.currency !== "usd" || transfer.source_transaction !== order.charge_id) {
      throw new MarketplaceError("Existing transfer needs owner review.");
    }
    await settlePayoutDeductions(this.sql, order.id, transfer.id);
  }

  private async refund(order: Order) {
    if (!order.charge_id || order.transfer_id || order.payout_net_cents != null)
      throw new MarketplaceError("Only payments without a started seller payout can be refunded here. Reconcile any uncertain payout before refunding.");
    const charge = await this.stripe.charges.retrieve(order.charge_id);
    if (charge.disputed) throw new MarketplaceError("Resolve this disputed payment in Stripe before refunding.");
    if (!charge.paid || charge.amount !== order.gross_cents)
      throw new MarketplaceError("The original payment could not be verified for a full refund.");
    if (order.fulfillment_policy === SHIPPING_DEADLINE_POLICY.version && order.paid_at && !order.shipped_at) {
      await this.sql.query("UPDATE marketplace_orders SET cancellation_reason=coalesce(cancellation_reason,'unshipped_sale_canceled') WHERE id=$1", [order.id]);
    }
    const refunds = await this.stripe.refunds.list({ charge: order.charge_id, limit: 100 });
    const previous = refunds.data.find(refund => refund.metadata?.marketplaceOrderId === order.id &&
      !["failed","canceled"].includes(refund.status ?? ""));
    // Recover a full refund made in Stripe itself, rather than creating another.
    if (!previous && charge.amount_refunded > 0) {
      const succeeded = refunds.data.filter(r => r.status === "succeeded");
      if (charge.refunded && succeeded.reduce((n,r) => n + r.amount,0) === order.gross_cents) {
        await this.recordRefund(order, succeeded[0]!.id, true);
        return;
      }
      throw new MarketplaceError("This payment has an existing partial or pending refund. The owner must resolve the full refund in Stripe.");
    }
    if (!previous && refunds.data.some(r => r.metadata?.marketplaceOrderId === order.id))
      throw new MarketplaceError("Stripe refund failed or was canceled. The owner must resolve it in Stripe before retrying.");
    const refund = previous ?? await this.stripe.refunds.create({
      charge: order.charge_id, amount: order.gross_cents, metadata: { marketplaceOrderId: order.id },
    }, { idempotencyKey: `market-refund:${order.id}` });
    if (refund.status === "failed" || refund.status === "canceled") throw new MarketplaceError("Stripe refund failed. Review it in Stripe before retrying.");
    if (refund.amount !== order.gross_cents)
      throw new MarketplaceError("The refund amount does not match the full buyer total. Owner review is required.");
    await this.recordRefund(order, refund.id, refund.status === "succeeded");
  }

  private async recordRefund(order: Order, refundId: string, succeeded: boolean) {
    await this.sql.query("BEGIN");
    try {
      await this.sql.query(`UPDATE marketplace_orders SET state=$2,refund_id=$3,refunded_at=CASE WHEN $2='refunded' THEN coalesce(refunded_at,now()) ELSE NULL END,
        deadline_error=NULL,deadline_retry_at=NULL,
        cancellation_reason=CASE WHEN fulfillment_policy=$4 AND paid_at IS NOT NULL AND shipped_at IS NULL
          THEN coalesce(cancellation_reason,'unshipped_sale_canceled') ELSE cancellation_reason END WHERE id=$1`,
        [order.id, succeeded ? "refunded" : "refund_pending", refundId,SHIPPING_DEADLINE_POLICY.version]);
      if (succeeded) {
        // A fully refunded payout no longer funds any old cancellation debt.
        // Out-of-band refund callers must reconcile/reverse its Stripe transfer first.
        await this.sql.query("UPDATE cancellation_fee_allocations SET voided_at=coalesce(voided_at,now()) WHERE payout_order_id=$1", [order.id]);
        await assessCancellationFee(this.sql, order.id);
        if (order.fulfillment_policy === SHIPPING_DEADLINE_POLICY.version && order.paid_at && !order.shipped_at)
          await enqueueMarketplaceEmails(this.sql, order.id, "canceled");
      }
      await this.sql.query("COMMIT");
    } catch (error) { await this.sql.query("ROLLBACK"); throw error; }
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
          const refunds = await this.stripe.refunds.list({ charge: chargeId, limit: 100 });
          const succeeded = refunds.data.filter(r => r.status === "succeeded");
          if (charge.amount !== order.gross_cents || succeeded.reduce((n,r) => n+r.amount,0) !== order.gross_cents) {
            const pending = refunds.data.find(r => r.amount === order.gross_cents && ["pending","requires_action"].includes(r.status ?? ""));
            if (charge.amount === order.gross_cents && pending) {
              await this.recordRefund(order, pending.id, false);
              return;
            }
            throw new MarketplaceError("The buyer's full refund is not yet confirmed. Retry after Stripe confirms it.");
          }
          // Preserve existing Dashboard-refund transfer recovery, and restore
          // cancellation debt only AFTER the seller transfer is reversed.
          let transferId = order.transfer_id;
          if (!transferId && order.payout_net_cents != null && order.payout_net_cents > 0) {
            const previous = (await this.stripe.transfers.list({ transfer_group: id, limit: 100 })).data.find(t => t.metadata.marketplaceOrderId === id);
            if (!previous || previous.amount !== order.payout_net_cents || previous.source_transaction !== chargeId ||
                previous.destination !== order.seller_account_id || previous.currency !== "usd")
              throw new MarketplaceError("An uncertain seller transfer requires owner review before refund accounting.");
            transferId = previous.id;
          }
          if (transferId) {
            const transfer = await this.stripe.transfers.retrieve(transferId);
            if (!transfer.reversed) await this.stripe.transfers.createReversal(transfer.id, {}, { idempotencyKey: `market-refund-reversal:${id}` });
          }
          await this.recordRefund(order, succeeded[0]!.id, true);
        } else if (charge.amount_refunded > 0) {
          const refunds = await this.stripe.refunds.list({ charge: chargeId, limit: 100 });
          const pending = refunds.data.find(r => r.amount === order.gross_cents && ["pending","requires_action"].includes(r.status ?? ""));
          if (pending) await this.recordRefund(order, pending.id, false);
          else await this.sql.query("UPDATE marketplace_orders SET state='partial_refund_review' WHERE id=$1", [id]);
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

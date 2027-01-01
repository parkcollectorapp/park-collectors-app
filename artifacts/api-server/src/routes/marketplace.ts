import { Router, type Request, type Response } from "express";
import { resellerRankings } from "../lib/resellerRankings";
import { sellerReviews, submitSellerReview, publicSellerReview } from "../lib/sellerReviews";
import { SubmitSellerReviewBody } from "@workspace/api-zod";
import { pool } from "@workspace/db";
import { cancellationBalance } from "../lib/cancellationFees";
import { currentUserId, isAdminEmail } from "../lib/collectorAccess";
import { hasCompletedCollectorProfile } from "../lib/collectorProfileAccess";
import { MarketplaceError } from "../lib/marketplacePolicy";
import { QuoteOrderLabelBody, BuyOrderLabelBody, GetSellerShippingProfileResponse, SaveSellerShippingProfileBody, SaveSellerShippingProfileResponse } from "@workspace/api-zod";
import { SHIPPING_CONFIG } from "../lib/shippingConfig";
import { withMarketplace } from "../lib/marketplace";
import { getStripeClient, stripeReady } from "../stripeClient";
import { ActOnMarketplaceOrderBody, ActOnMarketplaceOrderResponse, GetMarketplaceOrdersResponse, CheckoutListingBody, QuoteListingShippingBody } from "@workspace/api-zod";
import { applySellerParcel, calculateShipping, createPrintifyShippingQuote, usZip } from "../lib/marketplaceShipping";
import { getPrintifyProduct, getPrintifyVariants } from "../lib/printifyFulfillment";
import {
  CreateMarketplaceOfferBody, RespondMarketplaceOfferBody,
  GetAdminMarketplaceOffersResponse, CancelAdminMarketplaceOfferParams, CancelAdminMarketplaceOfferBody,
  CancelAdminMarketplaceOfferResponse,
} from "@workspace/api-zod";
import { adminAcceptedOfferRows, cancelAcceptedMarketplaceOffer, negotiateOffer, offerRows } from "../lib/marketplaceOffers";
import { checkoutSelection } from "../lib/marketplaceBundles";
import { kickMemberNotifications } from "../lib/memberNotifications";
import { orderTracking } from "../lib/orderTracking";
import { notifyCarrierDelivery, withOrderTrackingLock } from "../lib/orderDeliveryNotifications";
import { GetOrderTrackingParams, GetOrderTrackingResponse } from "@workspace/api-zod";
import { UpdateOrderTrackingBody, UpdateOrderTrackingResponse } from "@workspace/api-zod";
import { correctOrderTracking } from "../lib/orderTrackingCorrection";
import { guestBuyerScope } from "../lib/marketplaceGuestAccess";
import {
  GetOrderReassignmentOptionsParams, GetOrderReassignmentOptionsResponse,
  ReassignMarketplaceOrderParams, ReassignMarketplaceOrderBody, ReassignMarketplaceOrderResponse,
} from "@workspace/api-zod";
import { orderReassignmentOptions, reassignMarketplaceOrder } from "../lib/orderReassignment";
import {
  CreateMarketplaceBundleLinkBody, CreateMarketplaceBundleLinkResponse,
  GetMyMarketplaceBundleLinksResponse, UpdateMarketplaceBundleLinkParams,
  UpdateMarketplaceBundleLinkBody, UpdateMarketplaceBundleLinkResponse,
} from "@workspace/api-zod";
import {
  createMarketplaceBundleRequest, listMarketplaceBundleRequests, updateMarketplaceBundleRequest,
} from "../lib/marketplaceBundleLinks";

const router = Router();

router.get("/collectors/marketplace/offers", run(async (req,res) => {
  res.json(await offerRows(pool,(await member(req)).id));
}));
router.post("/collectors/marketplace/offers", run(async (req,res) => {
  const viewer = await member(req); originFor(req);
  const body = CreateMarketplaceOfferBody.safeParse(req.body);
  if (!body.success) throw new MarketplaceError("Enter a valid item-price offer.",400);
  const sql = await pool.connect();
  try {
    const id = await negotiateOffer(sql,viewer.id,body.data);
    res.json((await offerRows(sql,viewer.id)).find(o=>o.id===id));
    kickMemberNotifications();
  } finally { sql.release(); }
}));
router.post("/collectors/marketplace/offers/:id", run(async (req,res) => {
  const viewer = await member(req); originFor(req);
  const body = RespondMarketplaceOfferBody.safeParse(req.body), id = Number(req.params.id);
  if (!body.success || !Number.isSafeInteger(id) || id<1) throw new MarketplaceError("Invalid offer response.",400);
  const sql = await pool.connect();
  try {
    await negotiateOffer(sql,viewer.id,{...body.data,id});
    res.json((await offerRows(sql,viewer.id)).find(o=>o.id===id));
    kickMemberNotifications();
  } finally { sql.release(); }
}));
router.post("/collectors/marketplace/bundle-links", run(async (req,res) => {
  const viewer = await member(req);
  originFor(req);
  const body = CreateMarketplaceBundleLinkBody.safeParse(req.body);
  if (!body.success) throw new MarketplaceError("Choose 2–20 listings and set a valid price for each one.", 400);
  const sql = await pool.connect();
  let created;
  try {
    created = await createMarketplaceBundleRequest(sql, viewer.id, body.data.items);
  } finally { sql.release(); }
  res.json(CreateMarketplaceBundleLinkResponse.parse({ id: created.id, token: created.token }));
}, "The seller bundle could not be saved. Refresh your listings and try again."));
router.get("/collectors/marketplace/bundle-links", run(async (req,res) => {
  const viewer = await member(req);
  res.json(GetMyMarketplaceBundleLinksResponse.parse(await listMarketplaceBundleRequests(pool, viewer.id)));
}));
router.patch("/collectors/marketplace/bundle-links/:id", run(async (req,res) => {
  const viewer = await member(req); originFor(req);
  const params = UpdateMarketplaceBundleLinkParams.safeParse(req.params);
  const body = UpdateMarketplaceBundleLinkBody.safeParse(req.body);
  if (!params.success || !body.success) throw new MarketplaceError("Refresh and enter a valid revised bundle.",400);
  const sql = await pool.connect();
  let updated;
  try {
    updated = await updateMarketplaceBundleRequest(sql, viewer.id, params.data.id, body.data.version, body.data.items);
  } finally { sql.release(); }
  res.json(UpdateMarketplaceBundleLinkResponse.parse(updated));
}));
router.get("/collectors/admin/marketplace/offers", run(async (req,res) => {
  const viewer = await member(req);
  if (!viewer.admin) throw new MarketplaceError("Owner access is required.", 403);
  res.json(GetAdminMarketplaceOffersResponse.parse(await adminAcceptedOfferRows(pool)));
}));
router.post("/collectors/admin/marketplace/offers/:id/cancel", run(async (req,res) => {
  const viewer = await member(req);
  if (!viewer.admin) throw new MarketplaceError("Owner access is required.", 403);
  originFor(req);
  const params = CancelAdminMarketplaceOfferParams.safeParse(req.params);
  const body = CancelAdminMarketplaceOfferBody.safeParse(req.body);
  if (!params.success || !body.success) throw new MarketplaceError("Refresh and choose a current accepted offer.", 400);
  const sql = await pool.connect();
  let result;
  try { result = await cancelAcceptedMarketplaceOffer(sql, params.data.id, body.data.version); }
  finally { sql.release(); }
  res.json(CancelAdminMarketplaceOfferResponse.parse(result));
}));

function originFor(req: Request) {
  const origins = [process.env.REPLIT_DOMAINS, process.env.REPLIT_DEV_DOMAIN].filter(Boolean)
    .flatMap(value => value!.split(",")).map(value => `https://${value.trim()}`);
  if (process.env.POPCORN_APP_URL) origins.push(new URL(process.env.POPCORN_APP_URL).origin);
  const origin = req.get("origin");
  if (!origin || !origins.includes(origin)) throw new MarketplaceError("Open payments from the app's configured URL.", 400);
  return origin;
}

async function member(req: Request) {
  const id = currentUserId(req);
  if (!id) throw new MarketplaceError("Sign in is required.", 401);
  const { rows: [profile] } = await pool.query("SELECT id,email,group_confirmed FROM collector_profiles WHERE id=$1", [id]);
  if (!profile?.group_confirmed) throw new MarketplaceError("Complete your collector profile first.", 403);
  return { id, email: profile.email as string, admin: isAdminEmail(profile.email) };
}

async function orderRows(viewer: { id: string; admin: boolean }, orderId?: string) {
  const { rows } = await pool.query(`SELECT o.*,b.name AS buyer_name,s.name AS seller_name,
    po.size AS printify_size,po.status AS printify_status,
    r.id AS review_id,r.rating AS review_rating,r.comment AS review_comment,r.created_at AS review_created_at,
    r.is_automatic AS review_is_automatic,
    i.category AS issue_category,i.details AS issue_details,i.reported_at AS issue_reported_at,
    i.resolved_at AS issue_resolved_at,i.resolution AS issue_resolution,
    coalesce((SELECT sum(a.amount_cents) FROM cancellation_fee_allocations a WHERE a.fee_order_id=o.id AND a.settled_at IS NOT NULL AND a.voided_at IS NULL),0)::int AS cancellation_recovered
    FROM marketplace_orders o
    LEFT JOIN collector_profiles b ON b.id=o.buyer_id JOIN collector_profiles s ON s.id=o.seller_id
    LEFT JOIN seller_reviews r ON r.order_id=o.id
    LEFT JOIN order_delivery_issues i ON i.order_id=o.id
    LEFT JOIN printify_orders po ON po.order_id=o.id
    WHERE ($2::boolean OR o.buyer_id=$1 OR o.seller_id=$1)
      AND ($3::text IS NOT NULL OR o.state <> 'listed' OR o.seller_id=$1 OR $2::boolean)
      AND ($3::text IS NULL OR o.id=$3)
    ORDER BY o.created_at DESC`, [viewer.id,viewer.admin,orderId ?? null]);
  return rows.map(row => ({
    id: row.id, buyerId: row.buyer_id, buyerName: row.buyer_name ?? "Guest buyer", sellerId: row.seller_id, sellerName: row.seller_name,
    bucketName: row.bucket_name, state: row.state, itemCents: row.item_cents, shippingCents: row.shipping_cents,
    grossCents: row.gross_cents,
    ...((viewer.admin || row.seller_id === viewer.id) ? { feeCents: row.fee_cents, netCents: row.net_cents,
      platformFeeCents: row.platform_fee_cents, processingFeeCents: row.processing_fee_cents, feeModel: row.fee_model,
      bundleDiscountCents:row.bundle_discount_cents,
      labelState: row.label_state, labelShipmentId: row.label_shipment_id, labelRateId: row.label_rate_id,
      labelUrl: row.label_url, labelPurchasedAt: row.label_purchased_at?.toISOString() ?? null,
      postageCents: row.postage_cents, labelMessage: row.label_message,
      cancellationFeeCents: row.cancellation_fee_cents, cancellationFeeRecoveredCents: row.cancellation_recovered,
      cancellationError: row.deadline_error,
      payoutDeductionCents: row.payout_deduction_cents, actualPayoutCents: row.payout_net_cents,
      labelParcel: row.label_quote?.parcel ?? row.shipping_quote?.parcel ?? SHIPPING_CONFIG.defaultParcel } : {}),
    shippingEstimated: row.shipping_quote?.estimated ?? false, shippingLabel: row.shipping_quote?.label ?? "Shipping",
    quantity: row.quantity, bundleItemCount:(row.bundle_items ?? []).reduce((sum:number,item:{quantity?:number})=>sum+(item.quantity??1),0),
    bundleItems:(row.bundle_items ?? []).map((item:{listingId:number;title:string;amountCents:number;quantity?:number})=>({
      listingId:item.listingId,title:item.title,amountCents:item.amountCents,quantity:item.quantity??1,
    })),
    shipBy: row.ship_by?.toISOString() ?? null, cancellationReason: row.cancellation_reason,
    size: row.printify_size ?? null, printifyStatus: row.printify_status ?? null,
    createdAt: row.created_at.toISOString(), paidAt: row.paid_at?.toISOString() ?? null,
    shippedAt: row.shipped_at?.toISOString() ?? null, deliveredAt: row.delivered_at?.toISOString() ?? null,
    releasedAt: row.released_at?.toISOString() ?? null, refundedAt: row.refunded_at?.toISOString() ?? null,
    manuallyArchived: Boolean(row.manual_archived_at), manualArchivedAt: row.manual_archived_at?.toISOString() ?? null,
    buyerAcceptedDelivery: Boolean(row.delivered_at && row.delivery_confirmed_by &&
      (row.delivery_confirmed_by === row.buyer_id ||
        (row.buyer_email && row.delivery_confirmed_by === guestBuyerScope(row.buyer_email)))),
    carrier: row.carrier, trackingNumber: row.tracking_number, transferId: row.transfer_id,
     refundId: row.refund_id, shippingDetails: row.state === "listed" ? null : row.shipping_details,
    deliveryIssue: row.issue_reported_at ? {category:row.issue_category,details:row.issue_details,
      reportedAt:row.issue_reported_at.toISOString(),resolvedAt:row.issue_resolved_at?.toISOString()??null,resolution:row.issue_resolution} : null,
    canReview: viewer.id === row.buyer_id && row.buyer_id !== row.seller_id && !row.review_id &&
      ["delivered","released","refunding","refunded"].includes(row.state) && Boolean(row.paid_at && row.delivered_at),
    review: row.review_id ? publicSellerReview({ id: row.review_id, rating: row.review_rating,
      comment: row.review_comment, created_at: row.review_created_at, reviewer_name: row.buyer_name,
      is_automatic: row.review_is_automatic }) : null,
  }));
}

function run(handler: (req: Request, res: Response) => Promise<void>, failureMessage = "Stripe could not complete this request. No successful payout is assumed. Please refresh and retry or contact the owner.") {
  return async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "private, no-store");
    try { await handler(req, res); }
    catch (error) {
      if (error instanceof MarketplaceError) { res.status(error.status).json({ error: error.message }); return; }
      req.log?.error({ err: error }, "Marketplace request failed");
      res.status(502).json({ error: failureMessage });
    }
  };
}

router.post("/collectors/marketplace/orders/:id/review", run(async (req, res) => {
  const viewer = await member(req);
  const body = SubmitSellerReviewBody.safeParse(req.body);
  const id = String(req.params.id);
  if (!body.success || !/^[0-9a-f-]{36}$/i.test(id))
    throw new MarketplaceError("Choose 1–5 stars and keep the review within 2,000 characters.", 400);
  res.status(201).json(await submitSellerReview(pool, id, viewer.id, body.data));
}, "Your review could not be saved. Please try again."));

router.get("/collectors/marketplace/sellers/:id/reviews", run(async (req, res) => {
  await member(req);
  const page = req.query.page === undefined ? 1 : typeof req.query.page === "string" ? Number(req.query.page) : NaN;
  res.json(await sellerReviews(pool, String(req.params.id), page));
}, "Seller feedback could not be loaded. Please try again."));

router.get("/collectors/marketplace/reseller-rankings", run(async (req, res) => {
  const viewer = await member(req);
  res.setHeader("Cache-Control", "private, no-store");
  res.json(await resellerRankings(pool, viewer.id));
}));

router.get("/collectors/marketplace/payouts", run(async (req, res) => {
  const viewer = await member(req);
  if (!stripeReady()) {
    const shipping = await withMarketplace(service => service.shippingProfile(viewer.id));
    res.json({ connected: false, ready: false, checkoutAvailable: false, shippingProfileReady: shipping.configured, message: "Marketplace payments are opening shortly. You may create listings; buyers cannot pay until Stripe and your payout account are ready." }); return;
  }
  res.json(await withMarketplace(service => service.payoutStatus(viewer.id)));
}));

router.get("/collectors/marketplace/shipping-profile", run(async (req, res) => {
  const viewer = await member(req);
  res.json(GetSellerShippingProfileResponse.parse(await withMarketplace(service => service.shippingProfile(viewer.id))));
}));

router.put("/collectors/marketplace/shipping-profile", run(async (req, res) => {
  const viewer = await member(req);
  originFor(req);
  const body = SaveSellerShippingProfileBody.safeParse(req.body);
  if (!body.success) throw new MarketplaceError("Enter a complete US return address and valid package measurements.", 400);
  const postalCode = body.data.returnAddress.postalCode.trim();
  usZip(postalCode);
  const { returnAddress, parcel } = body.data;
  const saved = await withMarketplace(service => service.saveShippingProfile(viewer.id, {
    returnAddress: {
      ...returnAddress, name: returnAddress.name.trim(), line1: returnAddress.line1.trim(),
      line2: returnAddress.line2?.trim() || undefined, city: returnAddress.city.trim(),
      state: returnAddress.state.toUpperCase(), postalCode, country: "US",
    },
    parcel,
  }));
  res.json(SaveSellerShippingProfileResponse.parse(saved));
}));

router.post("/collectors/marketplace/onboard", run(async (req, res) => {
  const viewer = await member(req);
  const link = await withMarketplace(service => service.onboard(viewer, originFor(req)));
  res.json({ url: link.url });
}));

router.post("/collectors/marketplace/orders/:id/label/quote", run(async (req, res) => {
  const viewer = await member(req);
  originFor(req);
  const body = QuoteOrderLabelBody.safeParse(req.body);
  if (!body.success) throw new MarketplaceError("Enter a complete return address and valid package measurements.", 400);
  res.json(await withMarketplace(service => service.quoteLabel(String(req.params.id), viewer.id, viewer.admin, body.data)));
}));

router.post("/collectors/marketplace/orders/:id/label/buy", run(async (req, res) => {
  const viewer = await member(req);
  originFor(req);
  const body = BuyOrderLabelBody.safeParse(req.body);
  if (!body.success) throw new MarketplaceError("Choose a quoted postage service for this order.", 400);
  const id = String(req.params.id);
  await withMarketplace(service => service.buyLabel(id, viewer.id, viewer.admin, body.data));
  res.json((await orderRows(viewer, id))[0]);
}));

router.post("/collectors/marketplace/listings/:id/checkout", run(async (req, res) => {
  const viewer = await member(req);
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1 || id > 2_147_483_647) throw new MarketplaceError("Invalid listing.", 400);
  const { rows: [seller] } = await pool.query("SELECT member_id FROM listings WHERE id=$1", [id]);
  if (!seller || !(await hasCompletedCollectorProfile(seller.member_id))) throw new MarketplaceError("This seller is not currently eligible to sell.");
  const body = CheckoutListingBody.safeParse(req.body);
  if (!body.success) throw new MarketplaceError("A shipping quote and complete delivery address are required.", 400);
  res.json(await withMarketplace(service => service.checkout(id, viewer.id, originFor(req), { quoteToken: body.data.quoteToken, address: body.data.address, listingIds:body.data.listingIds,quantities:body.data.quantities,bundleToken:body.data.bundleToken,size:body.data.size })));
}));

router.post("/collectors/marketplace/listings/:id/shipping-quote", run(async (req, res) => {
  const viewer = await member(req);
  originFor(req);
  const id = Number(req.params.id);
  const body = QuoteListingShippingBody.safeParse(req.body);
  if (!Number.isSafeInteger(id) || id < 1 || !body.success) throw new MarketplaceError("Enter a valid listing and delivery ZIP.", 400);
  const { rows: [listing] } = await pool.query("SELECT * FROM listings WHERE id=$1", [id]);
  if (!listing || listing.type === "trade" || !["listed", "reserved"].includes(listing.status)) throw new MarketplaceError("Listing unavailable.", 404);
  if (listing.review_status !== "approved") throw new MarketplaceError("This listing is awaiting owner approval.", 409);
  if (listing.member_id === viewer.id) throw new MarketplaceError("You cannot buy your own listing.", 400);
  if (!(await hasCompletedCollectorProfile(listing.member_id))) throw new MarketplaceError("This seller is not currently eligible to sell.");
  const selection = await checkoutSelection(pool,id,viewer.id,body.data.listingIds,false,body.data.quantities,body.data.bundleToken);
  if (selection.rows.some(row=>row.quantity_available<(body.data.quantities?.[row.id]??1)))
    throw new MarketplaceError("The requested quantity is no longer available.",409);
  if (selection.listing.fulfillment_type === "printify") {
    // Printify listings: flat Printify shipping, no seller parcel or
    // EasyPost rating, and the chosen size is bound into the signed quote.
    const product = await getPrintifyProduct(pool, id);
    if (!product) throw new MarketplaceError("This print-on-demand listing is not fully set up yet. Please try again later.",409);
    if (!body.data.size) throw new MarketplaceError("Choose a size before calculating shipping.",400);
    const variants = await getPrintifyVariants(pool, id);
    if (!variants.some(variant=>variant.size===body.data.size))
      throw new MarketplaceError("Choose one of the available sizes for this tee.",400);
    res.json(createPrintifyShippingQuote(selection.listing, viewer.id, {
      postalCode: body.data.postalCode, country: body.data.country, size: body.data.size,
      quantity: body.data.quantities?.[id] ?? 1,
      firstCents: product.shipping_first_cents, additionalCents: product.shipping_additional_cents,
    }));
    return;
  }
  const sellerShipping = await withMarketplace(service => service.shippingProfile(selection.listing.member_id));
  if (!sellerShipping.configured) throw new MarketplaceError("The seller must save a return address and package details before buyers can check out.",409);
  if (usZip(sellerShipping.returnAddress!.postalCode)!==usZip(selection.listing.seller_zip??""))
    throw new MarketplaceError("The seller’s saved return ZIP does not match this listing’s ship-from ZIP. The seller must update shipping details before checkout.",409);
  const shippingListing = applySellerParcel(selection.listing,selection.rows,sellerShipping.parcel,body.data.quantities);
  res.json(await calculateShipping(shippingListing, viewer.id, body.data.postalCode, body.data.country));
}));

router.get("/collectors/marketplace/cancellation-balance", run(async (req, res) => {
  const viewer = await member(req);
  res.json(await cancellationBalance(pool, viewer.id));
}, "Cancellation fee balances could not be loaded. Please try again."));

router.get("/collectors/marketplace/orders", run(async (req, res) => {
  res.json(GetMarketplaceOrdersResponse.parse(await orderRows(await member(req))));
}));

router.get("/collectors/marketplace/orders/:id/reassignment-options", run(async (req, res) => {
  const viewer = await member(req);
  if (!viewer.admin) throw new MarketplaceError("Owner access is required.", 403);
  const params = GetOrderReassignmentOptionsParams.safeParse(req.params);
  if (!params.success) throw new MarketplaceError("Choose a valid order.", 400);
  res.json(GetOrderReassignmentOptionsResponse.parse(await orderReassignmentOptions(pool, params.data.id)));
}, "Reassignment options could not be loaded. Refresh the order and try again."));

router.post("/collectors/marketplace/orders/:id/reassign", run(async (req, res) => {
  const viewer = await member(req);
  if (!viewer.admin) throw new MarketplaceError("Owner access is required.", 403);
  originFor(req);
  const params = ReassignMarketplaceOrderParams.safeParse(req.params);
  const body = ReassignMarketplaceOrderBody.safeParse(req.body);
  if (!params.success || !body.success) throw new MarketplaceError("Choose a valid seller and refresh the order.", 400);
  if (!stripeReady()) throw new MarketplaceError("Stripe is not ready to verify the new seller’s payout account.", 503);
  const sql = await pool.connect();
  try {
    await reassignMarketplaceOrder(sql, getStripeClient(), params.data.id, viewer.id,
      body.data.expectedSellerId, body.data.sellerId);
  } finally { sql.release(); }
  const [updated] = await orderRows(viewer, params.data.id);
  if (!updated) throw new MarketplaceError("The order was reassigned but could not be refreshed. Reload the order.", 502);
  res.json(ReassignMarketplaceOrderResponse.parse(updated));
  kickMemberNotifications();
}, "The order assignment could not be confirmed. Refresh and review before retrying."));

router.patch("/collectors/marketplace/orders/:id/tracking", run(async (req, res) => {
  const viewer = await member(req);
  if (!viewer.admin) throw new MarketplaceError("Owner access is required to edit tracking.", 403);
  originFor(req);
  const params = GetOrderTrackingParams.safeParse(req.params);
  const body = UpdateOrderTrackingBody.safeParse(req.body);
  if (!params.success || !body.success) throw new MarketplaceError("Enter a valid carrier and tracking number.", 400);
  const sql = await pool.connect();
  try {
    const saved = await withOrderTrackingLock(sql, params.data.id, async () => {
      await correctOrderTracking(sql, params.data.id, viewer.admin, body.data);
      return true;
    });
    if (!saved) throw new MarketplaceError("Tracking is being checked. Please try saving again in a moment.", 409);
  } finally { sql.release(); }
  const [updated] = await orderRows(viewer, params.data.id);
  res.json(UpdateOrderTrackingResponse.parse(updated));
}, "The tracking correction could not be saved. Refresh the order and try again."));

router.get("/collectors/marketplace/orders/:id/tracking", run(async (req, res) => {
  const viewer = await member(req);
  const params = GetOrderTrackingParams.safeParse(req.params);
  if (!params.success) throw new MarketplaceError("Invalid order.", 400);
  const sql=await pool.connect();
  try {
    const progress=await withOrderTrackingLock(sql,params.data.id,async()=>{
      const value=await orderTracking.forViewer(sql,params.data.id,viewer);
      if(await notifyCarrierDelivery(sql,params.data.id,value)) kickMemberNotifications();
      await sql.query("UPDATE marketplace_orders SET tracking_checked_at=now() WHERE id=$1",[params.data.id]);
      return value;
    });
    if(!progress) throw new MarketplaceError("Tracking is being checked. Refresh in a moment.",409);
    res.json(GetOrderTrackingResponse.parse(progress));
  } finally { sql.release(); }
}, "Carrier tracking could not be loaded. Please try again shortly."));

router.post("/collectors/marketplace/orders/:id/action", run(async (req, res) => {
  const viewer = await member(req);
  originFor(req);
  const id = String(req.params.id);
  const body = ActOnMarketplaceOrderBody.safeParse(req.body);
  if (!body.success || !/^[0-9a-f-]{36}$/i.test(id)) throw new MarketplaceError("Invalid order action.", 400);
  await withMarketplace(service => service.act(id, viewer.id, viewer.admin, body.data.action, body.data.carrier, body.data.trackingNumber,body.data));
  const [result] = await orderRows(viewer, id);
  res.json(ActOnMarketplaceOrderResponse.parse(result));
  kickMemberNotifications();
}));

export default router;

import { Router, type Request, type Response } from "express";
import { createHash, randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import {
  ActOnGuestMarketplaceOrderBody, ActOnGuestMarketplaceOrderResponse,
  CheckoutGuestListingBody, ExchangeGuestMarketplaceAccessBody,
  GetGuestMarketplaceOrderResponse, GetGuestMarketplaceOrderTrackingResponse,
  GetPublicMarketplaceListingsResponse, SetMarketplaceListingFavoriteBody,
  SetMarketplaceListingFavoriteResponse, RecordMarketplaceListingViewResponse,
  QuoteGuestListingShippingBody, GetMarketplaceBundleLinkQueryParams,
  GetMarketplaceBundleLinkResponse, DecideMarketplaceBundleLinkParams, DecideMarketplaceBundleLinkBody,
} from "@workspace/api-zod";
import { MarketplaceError } from "../lib/marketplacePolicy";
import { hasCompletedCollectorProfile } from "../lib/collectorProfileAccess";
import { checkoutSelection } from "../lib/marketplaceBundles";
import { applySellerParcel, calculateShipping, createPrintifyShippingQuote, type SellerParcel } from "../lib/marketplaceShipping";
import { getPrintifyProduct, getPrintifyVariants } from "../lib/printifyFulfillment";
import { guestBuyerScope, guestOrderForRequest, guestTokenMatchesOrder, setGuestOrderCookie } from "../lib/marketplaceGuestAccess";
import { withMarketplace } from "../lib/marketplace";
import { stripeReady } from "../stripeClient";
import { loadCatalogDesigns } from "../lib/catalogDesignStore";
import { ObjectStorageService } from "../lib/objectStorage";
import { orderTracking } from "../lib/orderTracking";
import { SELLER_PHOTO_RULE_STARTED_AT } from "../lib/listingPhotos";
import { currentUserId } from "../lib/collectorAccess";
import { publicListingText } from "../lib/publicListingText";
import { getExistingListingThumbnail } from "../lib/listingPhotoVariants";
import { decideMarketplaceBundleRequest, verifyMarketplaceBundleLink } from "../lib/marketplaceBundleLinks";

const router = Router();
const storage = new ObjectStorageService();
const VIEWER_COOKIE = "pc_marketplace_viewer";

function visitorHash(req: Request, res: Response): string {
  const memberId = currentUserId(req);
  if (memberId) return createHash("sha256").update(`member:${memberId}`).digest("hex");

  const cookieHeader = req.get("cookie") ?? "";
  const existing = cookieHeader.split(";").map(part => part.trim())
    .find(part => part.startsWith(`${VIEWER_COOKIE}=`))?.slice(VIEWER_COOKIE.length + 1);
  const token = existing && /^[0-9a-f-]{36}$/i.test(existing) ? existing : randomUUID();
  if (token !== existing) {
    const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
    res.append("Set-Cookie", `${VIEWER_COOKIE}=${token}; Path=/api/marketplace; Max-Age=31536000; HttpOnly; SameSite=Lax${secure}`);
  }
  return createHash("sha256").update(`guest:${token}`).digest("hex");
}

function routeFailure(handler: (req: Request, res: Response) => Promise<void>) {
  return async (req: Request, res: Response) => {
    res.setHeader("Cache-Control", "private, no-store");
    try { await handler(req, res); }
    catch (error) {
      if (error instanceof MarketplaceError) { res.status(error.status).json({ error: error.message }); return; }
      req.log?.error({ err: error }, "Public marketplace request failed");
      res.status(502).json({ error: "This marketplace request could not be completed. Please refresh and try again." });
    }
  };
}

function originFor(req: Request) {
  const allowed = [process.env.REPLIT_DOMAINS, process.env.REPLIT_DEV_DOMAIN]
    .filter(Boolean).flatMap(value => value!.split(",").map(domain => `https://${domain.trim()}`));
  if (process.env.POPCORN_APP_URL) allowed.push(new URL(process.env.POPCORN_APP_URL).origin);
  const origin = req.get("origin");
  if (!origin || !allowed.includes(origin)) throw new MarketplaceError("Open payments from the app's configured URL.", 400);
  return origin;
}

router.get("/listings", routeFailure(async (req, res) => {
  visitorHash(req, res);
  const viewerId = currentUserId(req);
  const { canonicalDesignId } = await loadCatalogDesigns();
  const { rows } = await pool.query(`
    SELECT l.*,coalesce(l.item_title,b.name) AS bucket_name,b.image_url AS catalog_image_url,b.park AS park,p.name AS seller_name,
      EXISTS(SELECT 1 FROM bucket_announcement_log announcement_listing
        WHERE announcement_listing.listing_id=l.id AND announcement_listing.bucket_id=l.bucket_id
          AND announcement_listing.status='published') AS is_bucket_announcement_listing,
      (SELECT image_url FROM printify_products pp WHERE pp.listing_id=l.id) AS printify_image_url,
      (SELECT jsonb_agg(v.size ORDER BY v.sort,v.size) FROM printify_variants v WHERE v.listing_id=l.id) AS printify_sizes,
      (SELECT count(*)::int FROM marketplace_listing_views v WHERE v.listing_id=l.id) AS view_count,
      ($2::text IS NOT NULL AND EXISTS(SELECT 1 FROM marketplace_listing_favorites f
        WHERE f.listing_id=l.id AND f.member_id=$2)) AS is_favorited
    FROM listings l LEFT JOIN buckets b ON b.id=l.bucket_id
    JOIN collector_profiles p ON p.id=l.member_id
    WHERE l.review_status='approved' AND l.status='listed' AND l.type IN('sale','both','trade')
      AND l.quantity_available>0 AND p.group_confirmed=true
      AND (l.created_at<$1::timestamptz
        OR (l.photo_source='upload' AND jsonb_array_length(coalesce(l.photo_ids,'[]'::jsonb))>0)
        OR EXISTS(SELECT 1 FROM printify_products pp WHERE pp.listing_id=l.id)
        OR EXISTS(SELECT 1 FROM bucket_announcement_log announcement_listing
          WHERE announcement_listing.listing_id=l.id AND announcement_listing.bucket_id=l.bucket_id
            AND announcement_listing.status='published'))
      AND NOT EXISTS(SELECT 1 FROM member_account_controls c WHERE c.member_id=p.id AND c.suspended_at IS NOT NULL)
    ORDER BY l.created_at DESC`, [SELLER_PHOTO_RULE_STARTED_AT, viewerId]);
  const response = rows.map(row => {
    const id = String(row.id);
    return {
      id, bucketId: row.bucket_id ? canonicalDesignId(row.bucket_id) : `item-${id}`,
      bucketName: row.item_title ? publicListingText(row.item_title) : row.bucket_name,
      productCategory: row.product_category ?? "bucket",
      park: row.park ?? null,
      saleUnit: row.sale_unit ?? "single", itemCount: row.item_count ?? 1,
      itemTitle: row.item_title == null ? null : publicListingText(row.item_title),
      listingTitle: row.listing_title == null ? null : publicListingText(row.listing_title),
      referenceItemId: row.reference_item_id,
      photoUrls: row.printify_image_url
        ? [row.printify_image_url]
        : row.photo_source === "upload" && row.photo_ids?.length
        ? row.photo_ids.map((photoId: string) => `/api/marketplace/listing-photos/${encodeURIComponent(photoId)}`)
        : row.is_bucket_announcement_listing && row.catalog_image_url
          ? [row.catalog_image_url]
          : new Date(row.created_at) < SELLER_PHOTO_RULE_STARTED_AT && row.catalog_image_url ? [row.catalog_image_url] : [],
      fulfillmentType: row.fulfillment_type ?? "seller_ship",
      sizes: row.printify_sizes ?? [],
      sellerName: row.seller_name, type: row.type, price: Number(row.price),
      sellerZip: row.seller_zip ?? null,
      quantityAvailable: row.quantity_available, bundleEligible: row.bundle_eligible,
      status: "listed", reviewStatus: "approved",
      condition: publicListingText(row.condition), notes: publicListingText(row.notes), createdAt: row.created_at.toISOString(),
      viewCount: Number(row.view_count ?? 0), isFavorited: Boolean(row.is_favorited),
    };
  });
  res.json(GetPublicMarketplaceListingsResponse.parse(response));
}));

router.get("/bundle-links", routeFailure(async (req, res) => {
  const params = GetMarketplaceBundleLinkQueryParams.safeParse(req.query);
  if (!params.success) throw new MarketplaceError("Open a valid seller bundle link.", 400);
  const bundle = await verifyMarketplaceBundleLink(pool, params.data.token);
  res.json(GetMarketplaceBundleLinkResponse.parse({
    sellerName: bundle.sellerName,
    items: bundle.items,
    status: bundle.status,
    buyerNote: bundle.buyerNote,
    version: bundle.version,
  }));
}));

router.post("/bundle-links/:token/decision", routeFailure(async (req, res) => {
  const params = DecideMarketplaceBundleLinkParams.safeParse(req.params);
  const body = DecideMarketplaceBundleLinkBody.safeParse(req.body);
  if (!params.success || !body.success) throw new MarketplaceError("Choose approve or request changes and refresh the bundle.",400);
  const result = await decideMarketplaceBundleRequest(pool, params.data.token, body.data);
  res.json(GetMarketplaceBundleLinkResponse.parse({
    sellerName: result.sellerName,
    items: result.items,
    status: result.status,
    buyerNote: result.buyerNote,
    version: result.version,
  }));
}));

router.post("/listings/:id/view", routeFailure(async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) throw new MarketplaceError("Listing not found.", 404);
  const viewerId = currentUserId(req);
  const { rows: [listing] } = await pool.query(`
    SELECT l.id,l.member_id FROM listings l JOIN collector_profiles p ON p.id=l.member_id
    WHERE l.id=$1 AND l.review_status='approved' AND l.status='listed' AND l.type IN('sale','both','trade')
      AND l.quantity_available>0 AND p.group_confirmed=true
      AND (l.created_at<$2::timestamptz OR (l.photo_source='upload' AND jsonb_array_length(coalesce(l.photo_ids,'[]'::jsonb))>0)
        OR EXISTS(SELECT 1 FROM printify_products pp WHERE pp.listing_id=l.id)
        OR EXISTS(SELECT 1 FROM bucket_announcement_log announcement_listing
          WHERE announcement_listing.listing_id=l.id AND announcement_listing.bucket_id=l.bucket_id
            AND announcement_listing.status='published'))
      AND NOT EXISTS(SELECT 1 FROM member_account_controls c WHERE c.member_id=p.id AND c.suspended_at IS NOT NULL)`,
  [id, SELLER_PHOTO_RULE_STARTED_AT]);
  if (!listing) throw new MarketplaceError("Listing is no longer available.", 404);

  if (listing.member_id !== viewerId) {
    await pool.query(`
      INSERT INTO marketplace_listing_views(listing_id,visitor_hash) VALUES($1,$2)
      ON CONFLICT(listing_id,visitor_hash) DO NOTHING`,
    [id, visitorHash(req, res)]);
  }
  const { rows: [count] } = await pool.query(
    "SELECT count(*)::int AS view_count FROM marketplace_listing_views WHERE listing_id=$1", [id]);
  res.json(RecordMarketplaceListingViewResponse.parse({ viewCount: Number(count.view_count) }));
}));

router.put("/listings/:id/favorite", routeFailure(async (req, res) => {
  const memberId = currentUserId(req);
  if (!memberId) throw new MarketplaceError("Sign in to save marketplace listings.", 401);
  if (!await hasCompletedCollectorProfile(memberId))
    throw new MarketplaceError("Complete your collector profile before saving listings.", 403);
  const body = SetMarketplaceListingFavoriteBody.safeParse(req.body);
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1 || !body.success)
    throw new MarketplaceError("Choose a valid listing and saved state.", 400);
  const { rows: [listing] } = await pool.query(`
    SELECT l.id FROM listings l JOIN collector_profiles p ON p.id=l.member_id
    WHERE l.id=$1 AND l.review_status='approved' AND l.status='listed'
      AND l.type IN('sale','both','trade') AND l.quantity_available>0 AND p.group_confirmed=true AND l.member_id<>$3
      AND (l.created_at<$2::timestamptz OR (l.photo_source='upload' AND jsonb_array_length(coalesce(l.photo_ids,'[]'::jsonb))>0)
        OR EXISTS(SELECT 1 FROM printify_products pp WHERE pp.listing_id=l.id)
        OR EXISTS(SELECT 1 FROM bucket_announcement_log announcement_listing
          WHERE announcement_listing.listing_id=l.id AND announcement_listing.bucket_id=l.bucket_id
            AND announcement_listing.status='published'))
      AND NOT EXISTS(SELECT 1 FROM member_account_controls c WHERE c.member_id=p.id AND c.suspended_at IS NOT NULL)`,
  [id, SELLER_PHOTO_RULE_STARTED_AT, memberId]);
  if (!listing) throw new MarketplaceError("Listing is no longer available.", 404);
  if (body.data.favorited) {
    await pool.query(`
      INSERT INTO marketplace_listing_favorites(listing_id,member_id)
      SELECT $1,p.id FROM collector_profiles p WHERE p.id=$2
      ON CONFLICT(listing_id,member_id) DO NOTHING`, [id, memberId]);
  } else {
    await pool.query("DELETE FROM marketplace_listing_favorites WHERE listing_id=$1 AND member_id=$2", [id, memberId]);
  }
  res.json(SetMarketplaceListingFavoriteResponse.parse({ listingId: String(id), isFavorited: body.data.favorited }));
}));

router.get("/listing-photos/:id", routeFailure(async (req, res) => {
  const id = String(req.params.id);
  if (!/^[0-9a-f-]{36}$/i.test(id)) { res.status(404).end(); return; }
  const { rows: [upload] } = await pool.query(`
    SELECT u.object_path,u.content_type FROM contribution_uploads u
    WHERE u.id=$1 AND u.consumed_at IS NOT NULL AND u.object_path LIKE '/objects/listing-photos/%'
      AND EXISTS(SELECT 1 FROM listings l WHERE l.photo_source='upload' AND l.photo_ids @> $2::jsonb
        AND l.review_status='approved' AND l.status='listed' AND l.type IN('sale','both','trade') AND l.quantity_available>0)`,
  [id, JSON.stringify([id])]);
  if (!upload) { res.status(404).end(); return; }
  try {
    const original = await storage.getObjectEntityFile(upload.object_path);
    // Public traffic must never trigger an in-process image render (the
    // API's memory limit is the binding constraint). Serve the thumbnail
    // when one already exists — it is rendered when the photo is attached
    // to a listing — and fall back to the original photo when it doesn't.
    let file = original;
    let thumbnail = false;
    if (req.query.variant === "thumbnail") {
      const existing = await getExistingListingThumbnail(original);
      if (existing) {
        file = existing;
        thumbnail = true;
      }
    }
    res.setHeader("Cache-Control", thumbnail ? "public, max-age=3600" : "public, max-age=300");
    res.setHeader("Content-Type", thumbnail ? "image/webp" : upload.content_type);
    res.setHeader("X-Content-Type-Options", "nosniff");
    const stream = file.createReadStream();
    stream.on("error", () => { if (res.headersSent) res.destroy(); else res.status(404).end(); });
    stream.pipe(res);
  } catch { res.status(404).end(); }
}));

router.post("/listings/:id/shipping-quote", routeFailure(async (req, res) => {
  originFor(req);
  const body = QuoteGuestListingShippingBody.safeParse(req.body);
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1 || !body.success) throw new MarketplaceError("Enter a valid listing, email and delivery ZIP.", 400);
  const { rows: [listing] } = await pool.query("SELECT * FROM listings WHERE id=$1", [id]);
  if (!listing || listing.type === "trade" || listing.status !== "listed" || listing.quantity_available < 1)
    throw new MarketplaceError("Listing unavailable.", 404);
  if (listing.review_status !== "approved") throw new MarketplaceError("This listing is awaiting owner approval.", 409);
  if (!(await hasCompletedCollectorProfile(listing.member_id))) throw new MarketplaceError("This seller is not currently eligible to sell.");
  const selection = await checkoutSelection(pool, id, guestBuyerScope(body.data.email), body.data.listingIds, false, body.data.quantities, body.data.bundleToken);
  if (selection.rows.some(row => row.quantity_available < (body.data.quantities?.[row.id] ?? 1)))
    throw new MarketplaceError("The requested quantity is no longer available.", 409);
  if (selection.listing.fulfillment_type === "printify") {
    // Printify listings: same flat-rate signed quote as the member route.
    const product = await getPrintifyProduct(pool, id);
    if (!product) throw new MarketplaceError("This print-on-demand listing is not fully set up yet. Please try again later.", 409);
    if (!body.data.size) throw new MarketplaceError("Choose a size before calculating shipping.", 400);
    const variants = await getPrintifyVariants(pool, id);
    if (!variants.some(variant => variant.size === body.data.size))
      throw new MarketplaceError("Choose one of the available sizes for this tee.", 400);
    res.json(createPrintifyShippingQuote(selection.listing, guestBuyerScope(body.data.email), {
      postalCode: body.data.postalCode, country: body.data.country, size: body.data.size,
      quantity: body.data.quantities?.[id] ?? 1,
      firstCents: product.shipping_first_cents, additionalCents: product.shipping_additional_cents,
    }));
    return;
  }
  // Checkout re-applies the seller's saved parcel before verifying the
  // signed quote. Guest quotes must sign the same transformed listing:
  // applySellerParcel changes both package_weight_oz and shipping_parcel,
  // and both fields are part of the quote fingerprint.
  const { rows: [sellerShipping] } = await pool.query<{ parcel: SellerParcel | null }>(
    "SELECT parcel FROM seller_shipping_profiles WHERE member_id=$1", [selection.listing.member_id]);
  const shippingListing = sellerShipping?.parcel
    ? applySellerParcel(selection.listing, selection.rows, sellerShipping.parcel, body.data.quantities)
    : selection.listing;
  res.json(await calculateShipping(shippingListing, guestBuyerScope(body.data.email), body.data.postalCode, body.data.country));
}));

router.post("/listings/:id/checkout", routeFailure(async (req, res) => {
  const origin = originFor(req);
  if (!stripeReady()) throw new MarketplaceError("Marketplace payments are not configured yet.", 503);
  const body = CheckoutGuestListingBody.safeParse(req.body);
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1 || !body.success)
    throw new MarketplaceError("A valid email, shipping quote and delivery address are required.", 400);
  const { rows: [seller] } = await pool.query("SELECT member_id FROM listings WHERE id=$1", [id]);
  if (!seller || !(await hasCompletedCollectorProfile(seller.member_id)))
    throw new MarketplaceError("This seller is not currently eligible to sell.");
  const { rows: [listing] } = await pool.query("SELECT * FROM listings WHERE id=$1", [id]);
  if (!listing || listing.status !== "listed" || listing.quantity_available < 1 || listing.review_status !== "approved")
    throw new MarketplaceError("This listing is no longer available.", 409);
  res.json(await withMarketplace(service => service.checkout(
    id, guestBuyerScope(body.data.email), origin,
     { quoteToken: body.data.quoteToken, address: body.data.address, listingIds: body.data.listingIds, quantities: body.data.quantities, bundleToken: body.data.bundleToken, size: body.data.size },
    body.data.email,
  )));
}));

async function guestOrderRow(id: string) {
  const { rows: [row] } = await pool.query(`
    SELECT o.*,s.name AS seller_name,
      po.size AS printify_size,po.status AS printify_status,
      i.category AS issue_category,i.details AS issue_details,i.reported_at AS issue_reported_at,
      i.resolved_at AS issue_resolved_at,i.resolution AS issue_resolution
    FROM marketplace_orders o JOIN collector_profiles s ON s.id=o.seller_id
    LEFT JOIN order_delivery_issues i ON i.order_id=o.id
    LEFT JOIN printify_orders po ON po.order_id=o.id
    WHERE o.id=$1 AND o.buyer_id IS NULL`, [id]);
  if (!row) throw new MarketplaceError("Guest order not found.", 404);
  return GetGuestMarketplaceOrderResponse.parse({
    id: row.id, buyerId: null, buyerName: "Guest buyer", sellerId: row.seller_id, sellerName: row.seller_name,
    bucketName: row.bucket_name, state: row.state, itemCents: row.item_cents, shippingCents: row.shipping_cents,
    grossCents: row.gross_cents, quantity: row.quantity, bundleDiscountCents: row.bundle_discount_cents,
    bundleItemCount: (row.bundle_items ?? []).reduce((sum: number, item: { quantity?: number }) => sum + (item.quantity ?? 1), 0),
    bundleItems: (row.bundle_items ?? []).map((item: { listingId: number; title: string; amountCents: number; quantity?: number }) =>
      ({ listingId: item.listingId, title: item.title, amountCents: item.amountCents, quantity: item.quantity ?? 1 })),
    shippingEstimated: row.shipping_quote?.estimated ?? false, shippingLabel: row.shipping_quote?.label ?? "Shipping",
    shipBy: row.ship_by?.toISOString() ?? null, cancellationReason: row.cancellation_reason,
    size: row.printify_size ?? null, printifyStatus: row.printify_status ?? null,
    createdAt: row.created_at.toISOString(), paidAt: row.paid_at?.toISOString() ?? null,
    shippedAt: row.shipped_at?.toISOString() ?? null, deliveredAt: row.delivered_at?.toISOString() ?? null,
    releasedAt: row.released_at?.toISOString() ?? null, refundedAt: row.refunded_at?.toISOString() ?? null,
    carrier: row.carrier, trackingNumber: row.tracking_number, transferId: row.transfer_id, refundId: row.refund_id,
    shippingDetails: row.shipping_details,
    deliveryIssue: row.issue_reported_at ? { category: row.issue_category, details: row.issue_details,
      reportedAt: row.issue_reported_at.toISOString(), resolvedAt: row.issue_resolved_at?.toISOString() ?? null,
      resolution: row.issue_resolution } : null,
    canReview: false, review: null,
  });
}

router.post("/guest-access", routeFailure(async (req, res) => {
  originFor(req);
  const body = ExchangeGuestMarketplaceAccessBody.safeParse(req.body);
  if (!body.success || !await guestTokenMatchesOrder(body.data.orderId, body.data.token))
    throw new MarketplaceError("This order link is invalid or expired. Use the latest link from your order email.", 404);
  setGuestOrderCookie(res, body.data.token);
  res.json(await guestOrderRow(body.data.orderId));
}));

router.get("/guest-order", routeFailure(async (req, res) => {
  const id = await guestOrderForRequest(req);
  if (!id) throw new MarketplaceError("Open the secure order link from your email to view this order.", 401);
  res.json(await guestOrderRow(id));
}));

router.get("/guest-order/:id/tracking", routeFailure(async (req, res) => {
  const id = String(req.params.id);
  if (!/^[0-9a-f-]{36}$/i.test(id) || await guestOrderForRequest(req) !== id)
    throw new MarketplaceError("Guest order not found.", 404);
  res.json(GetGuestMarketplaceOrderTrackingResponse.parse(await orderTracking.forViewer(pool, id, { id: "", admin: false, guestOrder: true })));
}));

router.post("/guest-order/:id/action", routeFailure(async (req, res) => {
  originFor(req);
  const id = String(req.params.id);
  const body = ActOnGuestMarketplaceOrderBody.safeParse(req.body);
  if (!/^[0-9a-f-]{36}$/i.test(id) || await guestOrderForRequest(req) !== id)
    throw new MarketplaceError("Guest order not found.", 404);
  if (!body.success || !["receive", "confirm_delivery", "report_issue"].includes(body.data.action))
    throw new MarketplaceError("This action is not available for guest orders.", 400);
  await withMarketplace(service => service.act(id, `guest:${id}`, false, body.data.action,
    body.data.carrier, body.data.trackingNumber, body.data, true));
  res.json(ActOnGuestMarketplaceOrderResponse.parse(await guestOrderRow(id)));
}));

export default router;

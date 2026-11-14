import type { PoolClient } from "@workspace/db";
import { MarketplaceError, saleAmounts } from "./marketplacePolicy";
type Sql = Pick<PoolClient, "query">;

export function offerActionAllowed(offer: any, actor: string) {
  if (![offer.buyer_id, offer.seller_id].includes(actor)) throw new MarketplaceError("Offer not found.", 404);
  if (!["pending", "countered"].includes(offer.status) || offer.proposer_id === actor)
    throw new MarketplaceError("This offer is no longer awaiting your response.", 409);
}

export async function effectiveOfferListing(sql: Sql, listing: any, buyer: string) {
  const { rows: [offer] } = await sql.query(`SELECT amount_cents FROM marketplace_offers
    WHERE listing_id=$1 AND buyer_id=$2 AND status='accepted' AND listing_price=$3 AND listing_version=$4`,
  [listing.id, buyer, String(listing.price), listing.review_version]);
  return offer ? { ...listing, price: (offer.amount_cents / 100).toFixed(2) } : listing;
}

export async function offerRows(sql: Sql, member: string) {
  const { rows } = await sql.query(`SELECT o.*,b.name buyer_name,s.name seller_name,
    coalesce(l.item_title,k.name,'Marketplace item') title,
    (l.status='listed' AND l.review_status='approved' AND o.listing_price=l.price::text AND o.listing_version=l.review_version) available
    FROM marketplace_offers o JOIN listings l ON l.id=o.listing_id
    JOIN collector_profiles b ON b.id=o.buyer_id JOIN collector_profiles s ON s.id=o.seller_id
    LEFT JOIN buckets k ON k.id=l.bucket_id
    WHERE $1 IN(o.buyer_id,o.seller_id) ORDER BY o.updated_at DESC`, [member]);
  return rows.map(o => ({ id:o.id, listingId:o.listing_id, buyerId:o.buyer_id, sellerId:o.seller_id,
    buyerName:o.buyer_name, sellerName:o.seller_name, title:o.title, amountCents:o.amount_cents,
    proposerId:o.proposer_id, status:o.status, version:o.version, available:o.available }));
}

export async function adminAcceptedOfferRows(sql: Sql) {
  const { rows } = await sql.query(`SELECT o.id,o.listing_id,coalesce(l.item_title,b.name,'Marketplace item') title,
    s.name seller_name,buyer.name buyer_name,o.amount_cents,l.price::numeric::float8 asking_price,o.version,
    (l.status='listed' AND l.review_status='approved') available
    FROM marketplace_offers o JOIN listings l ON l.id=o.listing_id
    JOIN collector_profiles buyer ON buyer.id=o.buyer_id
    JOIN collector_profiles s ON s.id=o.seller_id
    LEFT JOIN buckets b ON b.id=l.bucket_id
    WHERE o.status='accepted'
    ORDER BY o.updated_at DESC LIMIT 200`);
  return rows.map(o => ({
    id:o.id, listingId:o.listing_id, title:o.title, sellerName:o.seller_name, buyerName:o.buyer_name,
    amountCents:o.amount_cents, askingPrice:Number(o.asking_price), version:o.version, available:o.available,
  }));
}

/** Owner cleanup for test negotiations; never changes the public listing or an existing order. */
export async function cancelAcceptedMarketplaceOffer(sql: Sql, offerId: number, version: number) {
  await sql.query("BEGIN");
  try {
    const { rows:[identity] } = await sql.query("SELECT listing_id FROM marketplace_offers WHERE id=$1", [offerId]);
    if (!identity) throw new MarketplaceError("Offer not found.", 404);
    const { rows:[listing] } = await sql.query("SELECT id,status,review_status FROM listings WHERE id=$1 FOR UPDATE", [identity.listing_id]);
    if (!listing) throw new MarketplaceError("Listing not found.", 404);
    const { rows:[offer] } = await sql.query("SELECT * FROM marketplace_offers WHERE id=$1 FOR UPDATE", [offerId]);
    if (!offer || offer.status !== "accepted") throw new MarketplaceError("Only an accepted offer can be canceled here.", 409);
    if (offer.version !== version) throw new MarketplaceError("This offer changed. Refresh and try again.", 409);
    const { rows:[order] } = await sql.query(`SELECT id FROM marketplace_orders
      WHERE listing_id=$1 AND buyer_id=$2 AND state NOT IN ('canceled','refunded') LIMIT 1`,
    [offer.listing_id, offer.buyer_id]);
    if (order) throw new MarketplaceError("This accepted offer has an order. Manage the order instead.", 409);
    const { rows:[saved] } = await sql.query(`UPDATE marketplace_offers SET status='canceled',
      version=version+1,updated_at=now() WHERE id=$1 AND version=$2 AND status='accepted' RETURNING id`,
    [offerId, version]);
    if (!saved) throw new MarketplaceError("This offer changed. Refresh and try again.", 409);
    await sql.query("COMMIT");
    return { success:true, listingRemainsActive:listing.status==="listed" && listing.review_status==="approved" };
  } catch (error) {
    await sql.query("ROLLBACK");
    throw error;
  }
}

export async function negotiateOffer(sql: Sql, actor: string, input: {
  listingId?: number; id?: number; amountCents?: number; action?: string; version?: number;
}) {
  await sql.query("BEGIN");
  try {
    // Listing first everywhere, including checkout: prevents accept/sale races.
    const listingId = input.listingId ?? (await sql.query("SELECT listing_id FROM marketplace_offers WHERE id=$1", [input.id])).rows[0]?.listing_id;
    const { rows:[listing] } = await sql.query("SELECT * FROM listings WHERE id=$1 FOR UPDATE", [listingId]);
    if (!listing || listing.status !== "listed" || listing.review_status !== "approved" || listing.type === "trade")
      throw new MarketplaceError("This listing is no longer available for offers.", 409);
    const {rows:[blocked]} = await sql.query(`SELECT 1 FROM member_blocks WHERE
      (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)`, [actor,listing.member_id]);
    if (blocked) throw new MarketplaceError("Offers are unavailable between these members.", 403);
    let offer;
    if (input.id) {
      offer = (await sql.query("SELECT * FROM marketplace_offers WHERE id=$1 FOR UPDATE", [input.id])).rows[0];
      if (!offer) throw new MarketplaceError("Offer not found.",404);
      offerActionAllowed(offer,actor);
      const blockedBuyer = await sql.query(`SELECT 1 FROM member_blocks WHERE
        (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)`,[offer.buyer_id,offer.seller_id]);
      if (blockedBuyer.rowCount) throw new MarketplaceError("Offers are unavailable between these members.",403);
      if (offer.version !== input.version || offer.listing_price !== String(listing.price) || offer.listing_version !== listing.review_version)
        throw new MarketplaceError("The offer or listing changed. Refresh before responding.",409);
    } else {
      if (listing.member_id === actor) throw new MarketplaceError("You cannot offer on your own listing.",400);
      const prior = (await sql.query("SELECT id FROM marketplace_offers WHERE listing_id=$1 AND buyer_id=$2",[listingId,actor])).rows[0];
      if (prior) throw new MarketplaceError("You already have an offer for this listing. Open Offers to view it.",409);
    }
    if (!offer || input.action === "counter") {
      if (!Number.isSafeInteger(input.amountCents) || input.amountCents! <= 0 || input.amountCents! > 99999999)
        throw new MarketplaceError("Enter a valid offer with at most two decimal places.",400);
      saleAmounts(input.amountCents! / 100, 0, {productCategory:listing.product_category,saleUnit:listing.sale_unit,itemCount:listing.item_count});
      if (!offer && input.amountCents! >= Math.round(Number(listing.price)*100))
        throw new MarketplaceError("Your offer must be below the asking price. You can buy at the asking price instead.",400);
    }
    const status = !offer ? "pending" : input.action === "accept" ? "accepted" : input.action === "decline" ? "declined" : "countered";
    const {rows:[saved]} = offer
      ? await sql.query(`UPDATE marketplace_offers SET status=$2,amount_cents=$3,proposer_id=$4,
          version=version+1,updated_at=now() WHERE id=$1 RETURNING *`,
        [offer.id,status,input.action==="counter"?input.amountCents:offer.amount_cents,input.action==="counter"?actor:offer.proposer_id])
      : await sql.query(`INSERT INTO marketplace_offers(listing_id,buyer_id,seller_id,amount_cents,listing_price,proposer_id,listing_version)
          VALUES($1,$2,$3,$4,$5,$2,$6) RETURNING *`,[listingId,actor,listing.member_id,input.amountCents,String(listing.price),listing.review_version]);
    const recipient = actor === saved.buyer_id ? saved.seller_id : saved.buyer_id;
    await sql.query(`INSERT INTO member_notification_events(id,member_id,kind,source_id)
      VALUES($1,$2,'offer',$3)`,[`offer:${saved.id}:${saved.version}`,recipient,String(saved.id)]);
    await sql.query("COMMIT");
    return saved.id as number;
  } catch(error) { await sql.query("ROLLBACK"); throw error; }
}

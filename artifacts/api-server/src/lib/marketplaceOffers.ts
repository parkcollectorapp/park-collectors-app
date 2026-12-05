import type { PoolClient } from "@workspace/db";
import { bundleSellerFees } from "@workspace/api-zod/marketplace-policy";
import { MarketplaceError, saleAmounts } from "./marketplacePolicy";
type Sql = Pick<PoolClient, "query">;

export function offerActionAllowed(offer: any, actor: string) {
  if (![offer.buyer_id, offer.seller_id].includes(actor)) throw new MarketplaceError("Offer not found.", 404);
  if (!["pending", "countered"].includes(offer.status) || offer.proposer_id === actor)
    throw new MarketplaceError("This offer is no longer awaiting your response.", 409);
}

export async function effectiveOfferListing(sql: Sql, listing: any, buyer: string) {
  const { rows: [offer] } = await sql.query(`SELECT amount_cents FROM marketplace_offers
    WHERE listing_id=$1 AND cardinality(bundle_listing_ids)=0 AND buyer_id=$2
      AND status='accepted' AND listing_price=$3 AND listing_version=$4`,
  [listing.id, buyer, String(listing.price), listing.review_version]);
  return offer ? { ...listing, price: (offer.amount_cents / 100).toFixed(2) } : listing;
}

export async function offerRows(sql: Sql, member: string) {
  const { rows } = await sql.query(`SELECT o.*,b.name buyer_name,s.name seller_name,
    CASE WHEN cardinality(o.bundle_listing_ids)>1 THEN 'Bundle offer · '||cardinality(o.bundle_listing_ids)||' items'
      ELSE coalesce(l.item_title,k.name,'Marketplace item') END title,
    ARRAY(SELECT coalesce(bl.item_title,bk.name,'Marketplace item')
      FROM unnest(o.bundle_listing_ids) WITH ORDINALITY AS bi(id,position)
      JOIN listings bl ON bl.id=bi.id LEFT JOIN buckets bk ON bk.id=bl.bucket_id ORDER BY bi.position) bundle_titles,
    CASE WHEN cardinality(o.bundle_listing_ids)=0
      THEN (l.status='listed' AND l.review_status='approved' AND o.listing_price=l.price::text AND o.listing_version=l.review_version)
      ELSE cardinality(o.bundle_listing_ids)>1 AND NOT EXISTS(
        SELECT 1 FROM unnest(o.bundle_listing_ids) bid(id) LEFT JOIN listings bl ON bl.id=bid.id
        WHERE bl.id IS NULL OR bl.status<>'listed' OR bl.review_status<>'approved' OR bl.quantity_available<1
          OR bl.member_id<>o.seller_id OR bl.bundle_eligible=false OR bl.type='trade'
          OR bl.seller_zip IS DISTINCT FROM l.seller_zip
          OR round(bl.price*100)::int IS DISTINCT FROM (o.bundle_listing_snapshots->bid.id::text->>'priceCents')::int
          OR bl.review_version IS DISTINCT FROM (o.bundle_listing_snapshots->bid.id::text->>'reviewVersion')::int
      ) END available
    FROM marketplace_offers o JOIN listings l ON l.id=o.listing_id
    JOIN collector_profiles b ON b.id=o.buyer_id JOIN collector_profiles s ON s.id=o.seller_id
    LEFT JOIN buckets k ON k.id=l.bucket_id
    WHERE $1 IN(o.buyer_id,o.seller_id) ORDER BY o.updated_at DESC`, [member]);
  return rows.map(o => {
    const bundleListingIds=o.bundle_listing_ids??[];
    const itemPrices=bundleListingIds.map((listingId:number)=>{
      const amountCents=o.bundle_listing_snapshots?.[String(listingId)]?.counterCents;
      return Number.isSafeInteger(amountCents)&&amountCents>0 ? {listingId,amountCents} : null;
    });
    return { id:o.id, listingId:o.listing_id, buyerId:o.buyer_id, sellerId:o.seller_id,
      buyerName:o.buyer_name, sellerName:o.seller_name, title:o.title, amountCents:o.amount_cents,
      proposerId:o.proposer_id, status:o.status, version:o.version, available:o.available,
      bundleListingIds, bundleTitles:o.bundle_titles??[],
      bundleItemPrices:itemPrices.length===bundleListingIds.length && itemPrices.every(Boolean)
        ? itemPrices
        : [] };
  });
}

export async function adminAcceptedOfferRows(sql: Sql) {
  const { rows } = await sql.query(`SELECT o.id,o.listing_id,
    CASE WHEN cardinality(o.bundle_listing_ids)>1 THEN 'Bundle offer · '||cardinality(o.bundle_listing_ids)||' items'
      ELSE coalesce(l.item_title,b.name,'Marketplace item') END title,
    s.name seller_name,buyer.name buyer_name,o.amount_cents,
    CASE WHEN cardinality(o.bundle_listing_ids)>1 THEN o.listing_price::numeric::float8 ELSE l.price::numeric::float8 END asking_price,o.version,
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
  listingId?: number; listingIds?: number[]; id?: number; amountCents?: number; bundleItemPrices?: {listingId:number;amountCents:number}[]; action?: string; version?: number;
}) {
  await sql.query("BEGIN");
  try {
    let ids: number[];
    if (input.id) {
      const {rows:[identity]} = await sql.query("SELECT listing_id,bundle_listing_ids FROM marketplace_offers WHERE id=$1", [input.id]);
      if (!identity) throw new MarketplaceError("Offer not found.",404);
      ids = identity.bundle_listing_ids?.length ? identity.bundle_listing_ids : [identity.listing_id];
    } else {
      ids = input.listingIds?.length ? input.listingIds : input.listingId ? [input.listingId] : [];
    }
    if (!ids.length || ids.length>20 || ids.some(id=>!Number.isSafeInteger(id)||id<1||id>2147483647) || new Set(ids).size!==ids.length)
      throw new MarketplaceError("Choose valid listings for this offer.",400);
    ids = [...ids].sort((a,b)=>a-b);
    const listingId = input.id ? ids[0] : input.listingId;
    if (!listingId || listingId!==ids[0] || (input.listingIds?.length && input.listingIds.length<2))
      throw new MarketplaceError("Refresh and select the complete bundle before sending an offer.",400);
    // Lock every listing in the same stable order used by checkout.
    const {rows:listings} = await sql.query("SELECT * FROM listings WHERE id=ANY($1::int[]) ORDER BY id FOR UPDATE", [ids]);
    if (listings.length!==ids.length) throw new MarketplaceError("One of these listings is no longer available for offers.",409);
    const listing = listings[0];
    if (listings.some(row=>row.status!=="listed" || row.review_status!=="approved" || row.type==="trade" || row.quantity_available<1))
      throw new MarketplaceError("This listing is no longer available for offers.", 409);
    if (ids.length>1 && (listings.some(row=>row.member_id!==listing.member_id || row.bundle_eligible===false) ||
        !listing.seller_zip || listings.some(row=>row.seller_zip!==listing.seller_zip)))
      throw new MarketplaceError("A bundle offer needs available, bundle-eligible listings from one seller with the same ship-from ZIP.",409);
    const {rows:[blocked]} = await sql.query(`SELECT 1 FROM member_blocks WHERE
      (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)`, [actor,listing.member_id]);
    if (blocked) throw new MarketplaceError("Offers are unavailable between these members.", 403);
    let offer: any;
    if (input.id) {
      offer = (await sql.query("SELECT * FROM marketplace_offers WHERE id=$1 FOR UPDATE", [input.id])).rows[0];
      if (!offer) throw new MarketplaceError("Offer not found.",404);
      offerActionAllowed(offer,actor);
      const blockedBuyer = await sql.query(`SELECT 1 FROM member_blocks WHERE
        (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)`,[offer.buyer_id,offer.seller_id]);
      if (blockedBuyer.rowCount) throw new MarketplaceError("Offers are unavailable between these members.",403);
      const snapshotChanged = ids.length>1 && listings.some(row=>{
        const saved=offer.bundle_listing_snapshots?.[String(row.id)];
        return !saved || saved.priceCents!==Math.round(Number(row.price)*100) || saved.reviewVersion!==row.review_version;
      });
      const currentTotal = listings.reduce((sum,row)=>sum+Math.round(Number(row.price)*100),0);
      if (offer.version !== input.version || snapshotChanged ||
          (ids.length===1 && (offer.listing_price !== String(listing.price) || offer.listing_version !== listing.review_version)) ||
          (ids.length>1 && Math.round(Number(offer.listing_price)*100)!==currentTotal))
        throw new MarketplaceError("The offer or listing changed. Refresh before responding.",409);
      if (input.action==="counter" && ids.length>1 && input.bundleItemPrices) {
        const prices=input.bundleItemPrices;
        if (prices.length!==ids.length || prices.some((item,index)=>item.listingId!==ids[index] ||
            !Number.isSafeInteger(item.amountCents) || item.amountCents<1 || item.amountCents>99999999))
          throw new MarketplaceError("Enter a price for each bundle item in the listed order.",400);
        if (prices.reduce((sum,item)=>sum+item.amountCents,0)!==input.amountCents)
          throw new MarketplaceError("The bundle counter total must match the sum of its item prices.",400);
      }
    } else {
      if (listing.member_id === actor) throw new MarketplaceError("You cannot offer on your own listing.",400);
      const prior = (await sql.query(`SELECT id FROM marketplace_offers WHERE buyer_id=$1
        AND (listing_id=ANY($2::int[]) OR bundle_listing_ids && $2::int[]) LIMIT 1`,[actor,ids])).rows[0];
      if (prior) throw new MarketplaceError("You already have an offer involving one of these listings. Open Offers to view it.",409);
    }
    if (!offer || input.action === "counter") {
      if (!Number.isSafeInteger(input.amountCents) || input.amountCents! <= 0 || input.amountCents! > 99999999)
        throw new MarketplaceError("Enter a valid offer with at most two decimal places.",400);
      if (ids.length===1) saleAmounts(input.amountCents! / 100, 0, {productCategory:listing.product_category,saleUnit:listing.sale_unit,itemCount:listing.item_count});
      else if (bundleSellerFees(input.amountCents!,listings.map(row=>({productCategory:row.product_category}))).netCents<=0)
        throw new MarketplaceError("The bundle offer is too low to cover marketplace selling fees.",400);
      const askingCents = listings.reduce((sum,row)=>sum+Math.round(Number(row.price)*100),0);
      if (!offer && input.amountCents! >= askingCents)
        throw new MarketplaceError("Your offer must be below the asking price. You can buy at the asking price instead.",400);
      if (ids.length>1 && input.amountCents!<ids.length)
        throw new MarketplaceError("A bundle offer must include at least one cent for each listing.",400);
    }
    const status = !offer ? "pending" : input.action === "accept" ? "accepted" : input.action === "decline" ? "declined" : "countered";
    const bundleSnapshots = Object.fromEntries(listings.map(row=>[String(row.id),{
      priceCents:Math.round(Number(row.price)*100),reviewVersion:row.review_version,
      ...(input.action!=="counter" && offer?.bundle_listing_snapshots?.[String(row.id)]?.counterCents
        ? {counterCents:offer.bundle_listing_snapshots[String(row.id)].counterCents}
        : {}),
      ...(input.action==="counter" && ids.length>1 && input.bundleItemPrices
        ? {counterCents:input.bundleItemPrices!.find(item=>item.listingId===row.id)!.amountCents}
        : {}),
    }]));
    const askingCents = listings.reduce((sum,row)=>sum+Math.round(Number(row.price)*100),0);
    const {rows:[saved]} = offer
      ? await sql.query(`UPDATE marketplace_offers SET status=$2,amount_cents=$3,proposer_id=$4,
          bundle_listing_snapshots=$5::jsonb,version=version+1,updated_at=now() WHERE id=$1 RETURNING *`,
        [offer.id,status,input.action==="counter"?input.amountCents:offer.amount_cents,
          input.action==="counter"?actor:offer.proposer_id,
          JSON.stringify(ids.length>1 && input.action==="counter" ? bundleSnapshots : offer.bundle_listing_snapshots)])
      : await sql.query(`INSERT INTO marketplace_offers
          (listing_id,bundle_listing_ids,bundle_listing_snapshots,buyer_id,seller_id,amount_cents,listing_price,proposer_id,listing_version)
          VALUES($1,$2::int[],$3::jsonb,$4,$5,$6,$7,$4,$8) RETURNING *`,
        [listingId,ids.length>1?ids:[],JSON.stringify(ids.length>1?bundleSnapshots:{}),actor,listing.member_id,input.amountCents,
          ids.length>1?(askingCents/100).toFixed(2):String(listing.price),listing.review_version]);
    const recipient = actor === saved.buyer_id ? saved.seller_id : saved.buyer_id;
    await sql.query(`INSERT INTO member_notification_events(id,member_id,kind,source_id)
      VALUES($1,$2,'offer',$3)`,[`offer:${saved.id}:${saved.version}`,recipient,String(saved.id)]);
    await sql.query("COMMIT");
    return saved.id as number;
  } catch(error) { await sql.query("ROLLBACK"); throw error; }
}

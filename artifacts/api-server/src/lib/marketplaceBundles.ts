import { createHash } from "node:crypto";
import type { PoolClient } from "@workspace/db";
import { bundleSellerFees } from "@workspace/api-zod/marketplace-policy";
import { effectiveOfferListing } from "./marketplaceOffers";
import { MarketplaceError } from "./marketplacePolicy";
import { SHIPPING_CONFIG } from "./shippingConfig";
import { SELLER_PHOTO_RULE_STARTED_AT } from "./listingPhotos";
import {
  assertMarketplaceBundleRows, verifyMarketplaceBundleLink,
} from "./marketplaceBundleLinks";

export type BundleItem = {
  listingId:number; bucketId:string|null; title:string; amountCents:number;
  productCategory:string; saleUnit:string; itemCount:number; reviewVersion:number;
  quantity?:number;
};
type Sql = Pick<PoolClient,"query">;

export function checkoutListingIds(primary:number, selected?:number[]) {
  const ids = selected ?? [primary];
  if (!Number.isSafeInteger(primary) || primary<1 || ids.length<1 || ids.length>20 ||
      ids.some(id=>!Number.isSafeInteger(id)||id<1||id>2147483647) || new Set(ids).size!==ids.length || !ids.includes(primary))
    throw new MarketplaceError("Select up to 20 distinct listings from one seller.",400);
  return [...ids].sort((a,b)=>a-b);
}

export function allocateBundleOffer(amountCents:number, listings:any[]) {
  const asking=listings.map(row=>Math.round(Number(row.price)*100));
  const askingTotal=asking.reduce((sum,value)=>sum+value,0);
  if (!Number.isSafeInteger(amountCents) || amountCents<listings.length || askingTotal<=0)
    throw new MarketplaceError("The accepted bundle offer cannot be split across these listings.",409);
  const distributable=amountCents-listings.length;
  const shares=asking.map(value=>1+Math.floor(distributable*value/askingTotal));
  let remainder=amountCents-shares.reduce((sum,value)=>sum+value,0);
  const order=asking.map((value,index)=>({index,remainder:(distributable*value)%askingTotal}))
    .sort((a,b)=>b.remainder-a.remainder || a.index-b.index);
  for (let i=0;remainder>0;i++,remainder--) shares[order[i%order.length].index]++;
  return shares;
}

export async function checkoutSelection(
  sql:Sql, primary:number, buyerId:string, selected?:number[], lock=false,
  quantities?:Record<string,number>, bundleToken?:string,
) {
  const bundleLink=bundleToken?await verifyMarketplaceBundleLink(sql,bundleToken):undefined;
  if (bundleLink?.requestId && bundleLink.status!=="approved") {
    throw new MarketplaceError("The buyer must approve this bundle before checkout.",409);
  }
  const bundlePayload=bundleLink?.payload;
  const tokenIds=bundlePayload?.items.map(item=>item.listingId);
  const ids=checkoutListingIds(primary,tokenIds??selected);
  if (bundlePayload && (
    primary!==ids[0] ||
    selected!==undefined && JSON.stringify(checkoutListingIds(primary,selected))!==JSON.stringify(ids) ||
    Object.values(quantities??{}).some(quantity=>quantity!==1)
  )) throw new MarketplaceError("This seller bundle link only applies to the exact items and quantities it contains.",400);
  if (Object.entries(quantities??{}).some(([id,qty])=>!ids.some(i=>String(i)===id)||!Number.isSafeInteger(qty)||qty<1||qty>1000))
    throw new MarketplaceError("Choose valid quantities for the selected listings.",400);
  const units=ids.reduce((sum,id)=>sum+(quantities?.[id]??1),0);
  if (units>20) throw new MarketplaceError("A checkout can contain at most 20 items.",400);
  const {rows} = await sql.query(`SELECT l.*,coalesce(l.item_title,b.name) bucket_name FROM listings l
    LEFT JOIN buckets b ON b.id=l.bucket_id WHERE l.id=ANY($1::int[]) ORDER BY l.id ${lock?"FOR UPDATE OF l":""}`,[ids]);
  if (rows.length!==ids.length) throw new MarketplaceError("One of these listings is no longer available.",404);
  if (bundlePayload) assertMarketplaceBundleRows(bundlePayload,rows);
  const seller=rows[0].member_id;
  if (seller===buyerId) throw new MarketplaceError("You cannot buy your own listing.",400);
  // Listings created by the bucket announcement monitor are sold with the
  // catalog photo as their photo — the public marketplace already displays
  // and sells them that way — so the seller-uploaded-photo rule does not
  // apply to them. bucket_announcement_log is the system's record of those
  // listings (same marker publicMarketplace uses), keyed by listing + bucket.
  let announcementListingKeys: Set<string> | null = null;
  const isAnnouncementListing = async (row: (typeof rows)[number]) => {
    if (!row.bucket_id) return false;
    if (!announcementListingKeys) {
      const { rows: logRows } = await sql.query(
        `SELECT listing_id,bucket_id FROM bucket_announcement_log
         WHERE listing_id=ANY($1::int[]) AND status='published'`, [ids]);
      announcementListingKeys = new Set(
        (logRows as { listing_id: number; bucket_id: string }[])
          .map(log => `${log.listing_id}:${log.bucket_id}`));
    }
    return announcementListingKeys.has(`${row.id}:${row.bucket_id}`);
  };
  // Printify-fulfilled listings (the owner's print-on-demand tees) sell with
  // a system-supplied Printify mockup, so the seller-uploaded-photo rule is
  // waived for them exactly as it is for announcement listings. A printify
  // row in printify_products is the marker. They also always check out on
  // their own: Printify is the shipper, so there is no shared parcel to
  // bundle with a seller-shipped item.
  let printifyListingIds: Set<number> | null = null;
  const isPrintifyListing = async (row: (typeof rows)[number]) => {
    if (row.fulfillment_type !== "printify") return false;
    if (!printifyListingIds) {
      const { rows: productRows } = await sql.query(
        "SELECT listing_id FROM printify_products WHERE listing_id=ANY($1::int[])", [ids]);
      printifyListingIds = new Set((productRows as { listing_id: number }[]).map(r => r.listing_id));
    }
    return printifyListingIds.has(row.id);
  };
  for (const row of rows) {
    if (row.member_id!==seller) throw new MarketplaceError("A bundle must contain listings from the same seller.",400);
    if (row.review_status!=="approved")
      throw new MarketplaceError("Every item needs owner approval before it can be purchased.",409);
    const printifyRow = await isPrintifyListing(row);
    if (printifyRow && ids.length>1)
      throw new MarketplaceError("Print-on-demand tees check out on their own. Remove the other items to buy this tee.",400);
    const photoRequired = new Date(row.created_at) >= SELLER_PHOTO_RULE_STARTED_AT;
    if (photoRequired && (row.photo_source!=="upload" || !Array.isArray(row.photo_ids) || row.photo_ids.length===0)
        && !(await isAnnouncementListing(row)) && !printifyRow)
      throw new MarketplaceError("Every listing needs seller-uploaded photos before it can be purchased.",409);
    if (row.type==="trade" || !["listed","reserved",...(lock?["sold"]:[])].includes(row.status))
      throw new MarketplaceError("Every bundle item must be an approved, available sale listing.",409);
    if (units>1 && row.bundle_eligible===false && !printifyRow)
      throw new MarketplaceError("This seller has marked one of these listings as not eligible for bundling. Buy it separately.",409);
    if (ids.length>1 && (!row.seller_zip || row.seller_zip!==rows[0].seller_zip))
      throw new MarketplaceError("Bundle listings must have the same seller ship-from ZIP.",409);
  }
  const unitsForOffer=ids.reduce((sum,id)=>sum+(quantities?.[id]??1),0);
  let effective:any[]=[];
  let bundleOfferApplied=false;
  if (bundlePayload) {
    const {rows:[acceptedOffer]}=await sql.query(`SELECT 1 FROM marketplace_offers
      WHERE buyer_id=$1 AND status='accepted'
        AND (listing_id=ANY($2::int[]) OR bundle_listing_ids && $2::int[]) LIMIT 1`,[buyerId,ids]);
    if (acceptedOffer) throw new MarketplaceError("An accepted offer already applies to one or more of these items. Complete that purchase from Offers instead.",409);
    effective=rows.map(row=>({...row,price:(bundlePayload.items.find(item=>item.listingId===row.id)!.priceCents/100).toFixed(2)}));
    bundleOfferApplied=true;
  } else if (ids.length>1) {
    const {rows:[bundleOffer]}=await sql.query(`SELECT amount_cents,listing_price,bundle_listing_snapshots
      FROM marketplace_offers WHERE listing_id=$1 AND bundle_listing_ids=$2::int[]
        AND buyer_id=$3 AND status='accepted' LIMIT 1`,[ids[0],ids,buyerId]);
    if (bundleOffer) {
      const {rows:[blocked]}=await sql.query(`SELECT 1 FROM member_blocks
        WHERE (blocker_id=$1 AND blocked_id=$2) OR (blocker_id=$2 AND blocked_id=$1)`,[buyerId,rows[0].member_id]);
      if (blocked) throw new MarketplaceError("Offers are unavailable between these members.",403);
      const askTotal=rows.reduce((sum,row)=>sum+Math.round(Number(row.price)*100),0);
      const stale=rows.some(row=>{
        const saved=bundleOffer.bundle_listing_snapshots?.[String(row.id)];
        return !saved || saved.priceCents!==Math.round(Number(row.price)*100) || saved.reviewVersion!==row.review_version;
      }) || Math.round(Number(bundleOffer.listing_price)*100)!==askTotal;
      if (stale) throw new MarketplaceError("The accepted bundle offer is no longer valid because a listing changed. Review Offers before paying.",409);
      if (unitsForOffer!==ids.length || ids.some(id=>(quantities?.[id]??1)!==1))
        throw new MarketplaceError("This accepted bundle offer covers one of each selected listing. Change quantities to one to use it.",409);
      const savedShares=rows.map(row=>bundleOffer.bundle_listing_snapshots?.[String(row.id)]?.counterCents);
      const hasItemizedCounter=savedShares.length===rows.length &&
        savedShares.every(value=>Number.isSafeInteger(value)&&value>0) &&
        savedShares.reduce((sum,value)=>sum+Number(value),0)===bundleOffer.amount_cents;
      const shares=hasItemizedCounter?savedShares as number[]:allocateBundleOffer(bundleOffer.amount_cents,rows);
      effective=rows.map((row,index)=>({...row,price:(shares[index]/100).toFixed(2)}));
      bundleOfferApplied=true;
    }
  }
  if (!bundleOfferApplied) {
    effective=[];
    for (const row of rows) effective.push(await effectiveOfferListing(sql,row,buyerId));
  }
  const items:BundleItem[]=effective.map(row=>({
    listingId:row.id,bucketId:row.bucket_id,title:row.bucket_name,amountCents:Math.round(Number(row.price)*100),
    productCategory:row.product_category,saleUnit:row.sale_unit,itemCount:row.item_count,reviewVersion:row.review_version,
    quantity:quantities?.[row.id]??1,
  }));
  if (units===1) return {listing:effective[0],items,rows,ids};
  const total=items.reduce((sum,item)=>sum+item.amountCents*(item.quantity??1),0);
  if (total<=0 || total>99999999) throw new MarketplaceError("Bundle item total must be no more than $999,999.99.",400);
  const parcels=rows.map(row=>({
    ...(SHIPPING_CONFIG.bucketParcels[row.bucket_id]??SHIPPING_CONFIG.defaultParcel),
    weightOz:Number(row.package_weight_oz??(SHIPPING_CONFIG.bucketParcels[row.bucket_id]??SHIPPING_CONFIG.defaultParcel).weightOz)*(quantities?.[row.id]??1),
    height:(SHIPPING_CONFIG.bucketParcels[row.bucket_id]??SHIPPING_CONFIG.defaultParcel).height*(quantities?.[row.id]??1),
  }));
  // Stack the protected item boxes: one shipment, without pretending that three
  // buckets fit inside the standard single-bucket box.
  const parcel={weightOz:parcels.reduce((sum,p)=>sum+p.weightOz,0),
    length:Math.max(...parcels.map(p=>p.length)),width:Math.max(...parcels.map(p=>p.width)),
    height:parcels.reduce((sum,p)=>sum+p.height,0)};
  const fingerprint=createHash("sha256").update(JSON.stringify(items)).digest("hex");
  return {ids,items,rows,listing:{...effective[0],id:ids[0],bucket_id:`bundle:${fingerprint}`,
    bucket_name:`Bundle of ${units} items · ${items[0].title}`,price:(total/100).toFixed(2),
    package_weight_oz:parcel.weightOz,shipping_parcel:parcel}};
}

export function bundleAmounts(items:BundleItem[],shippingCents:number) {
  const itemCents=items.reduce((sum,item)=>sum+item.amountCents*(item.quantity??1),0),grossCents=itemCents+shippingCents;
  if (!Number.isSafeInteger(shippingCents) || shippingCents<0 || grossCents>99999999)
    throw new MarketplaceError("Bundle total including shipping is too large.",400);
  const fees=bundleSellerFees(grossCents,items.flatMap(item=>Array(item.quantity??1).fill(item)));
  if (fees.netCents<=0) throw new MarketplaceError("The bundle must cover platform and processing fees.",400);
  return {itemCents,shippingCents,grossCents,...fees};
}

export function orderListingIds(order:{listing_id:number|null;bundle_items?:BundleItem[]}) {
  return order.bundle_items?.length ? order.bundle_items.map(item=>item.listingId) : order.listing_id ? [order.listing_id] : [];
}

import { createHash } from "node:crypto";
import type { PoolClient } from "@workspace/db";
import { bundleSellerFees } from "@workspace/api-zod/marketplace-policy";
import { effectiveOfferListing } from "./marketplaceOffers";
import { MarketplaceError } from "./marketplacePolicy";
import { SHIPPING_CONFIG } from "./shippingConfig";
import { SELLER_PHOTO_RULE_STARTED_AT } from "./listingPhotos";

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

export async function checkoutSelection(sql:Sql, primary:number, buyerId:string, selected?:number[], lock=false, quantities?:Record<string,number>) {
  const ids=checkoutListingIds(primary,selected);
  if (Object.entries(quantities??{}).some(([id,qty])=>!ids.some(i=>String(i)===id)||!Number.isSafeInteger(qty)||qty<1||qty>1000))
    throw new MarketplaceError("Choose valid quantities for the selected listings.",400);
  const units=ids.reduce((sum,id)=>sum+(quantities?.[id]??1),0);
  if (units>20) throw new MarketplaceError("A checkout can contain at most 20 items.",400);
  const {rows} = await sql.query(`SELECT l.*,coalesce(l.item_title,b.name) bucket_name FROM listings l
    LEFT JOIN buckets b ON b.id=l.bucket_id WHERE l.id=ANY($1::int[]) ORDER BY l.id ${lock?"FOR UPDATE OF l":""}`,[ids]);
  if (rows.length!==ids.length) throw new MarketplaceError("One of these listings is no longer available.",404);
  const seller=rows[0].member_id;
  if (seller===buyerId) throw new MarketplaceError("You cannot buy your own listing.",400);
  for (const row of rows) {
    if (row.member_id!==seller) throw new MarketplaceError("A bundle must contain listings from the same seller.",400);
    if (row.review_status!=="approved")
      throw new MarketplaceError("Every item needs owner approval before it can be purchased.",409);
    const photoRequired = new Date(row.created_at) >= SELLER_PHOTO_RULE_STARTED_AT;
    if (photoRequired && (row.photo_source!=="upload" || !Array.isArray(row.photo_ids) || row.photo_ids.length===0))
      throw new MarketplaceError("Every listing needs seller-uploaded photos before it can be purchased.",409);
    if (row.type==="trade" || !["listed","reserved",...(lock?["sold"]:[])].includes(row.status))
      throw new MarketplaceError("Every bundle item must be an approved, available sale listing.",409);
    if (units>1 && row.bundle_eligible===false)
      throw new MarketplaceError("This seller has marked one of these listings as not eligible for bundling. Buy it separately.",409);
    if (ids.length>1 && (!row.seller_zip || row.seller_zip!==rows[0].seller_zip))
      throw new MarketplaceError("Bundle listings must have the same seller ship-from ZIP.",409);
  }
  const effective = [];
  for (const row of rows) effective.push(await effectiveOfferListing(sql,row,buyerId));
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

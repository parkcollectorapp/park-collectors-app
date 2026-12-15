import { pool } from "@workspace/db";
import { platformFeePerSale } from "@workspace/api-zod/marketplace-policy";
import { referenceItemById, referenceCatalogItems } from "@workspace/api-zod/reference-catalog";

export const PRODUCT_CATEGORIES = ["bucket", "sipper", "pin", "loungefly", "medallion", "ears", "ice-cream-bucket"] as const;
export type ProductCategory = typeof PRODUCT_CATEGORIES[number];

export function validateResellerItem(input: {
  productCategory?: string; itemTitle?: string | null; referenceItemId?: string | null; bucketId: string; photoSource?: string; photoIds?: string[]; saleUnit?: string; itemCount?: number;
}, _memberType?: string | null) {
  const category = input.productCategory ?? "bucket";
  platformFeePerSale(input);
  if (!(PRODUCT_CATEGORIES as readonly string[]).includes(category)) throw new Error("Choose a supported item category.");
  if (category === "bucket") {
    if (input.photoSource !== "upload" || !input.photoIds?.length)
      throw new Error("Upload at least one photo of the actual item for every listing.");
    if (input.bucketId) return { productCategory: category as ProductCategory, itemTitle: null, referenceItemId: null };
    const title = input.itemTitle?.trim();
    if (!title || title.length > 200) throw new Error("Choose a catalog bucket or enter an item title of 1–200 characters.");
    return { productCategory: category as ProductCategory, itemTitle: title, referenceItemId: null };
  }
  const title = input.itemTitle?.trim();
  if (!title || title.length > 200) throw new Error("Enter an item title of 1–200 characters.");
  if (input.photoSource !== "upload" || !input.photoIds?.length)
    throw new Error("Upload at least one photo of the actual item for every listing.");
  const categories: Record<string, string> = { pin: "pins", sipper: "sippers", medallion: "medallions", ears: "ears", loungefly: "loungefly", "ice-cream-bucket": "ice-cream-buckets" };
  let referenceItemId = input.referenceItemId || null;
  if (referenceItemId && referenceItemById.get(referenceItemId)?.category !== categories[category]) {
    throw new Error("The selected catalog item does not match this listing category.");
  }
  if (!referenceItemId) {
    const matches = referenceCatalogItems.filter(i => i.category === categories[category] && i.name.trim().toLowerCase() === title.toLowerCase());
    if (matches.length === 1) referenceItemId = matches[0]!.id;
  }
  return { productCategory: category as ProductCategory, itemTitle: title, referenceItemId };
}

// Additive, idempotent compatibility migration. Never create fake catalog buckets.
export async function initializeResellerListings() {
  await pool.query(`ALTER TABLE listings
    ADD COLUMN IF NOT EXISTS product_category text NOT NULL DEFAULT 'bucket',
    ADD COLUMN IF NOT EXISTS item_title text,
    ADD COLUMN IF NOT EXISTS listing_title text,
    ADD COLUMN IF NOT EXISTS park text,
    ADD COLUMN IF NOT EXISTS sale_unit text NOT NULL DEFAULT 'single',
    ADD COLUMN IF NOT EXISTS item_count integer NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS quantity_available integer NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS bundle_eligible boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS inventory_version integer NOT NULL DEFAULT 1,
    ALTER COLUMN bucket_id DROP NOT NULL`);
  await pool.query(`ALTER TABLE marketplace_orders
    ADD COLUMN IF NOT EXISTS bundle_items jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS bundle_discount_cents integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS stock_reserved boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS buyer_email text,
    ALTER COLUMN buyer_id DROP NOT NULL`);
  await pool.query(`ALTER TABLE marketplace_email_deliveries ALTER COLUMN member_id DROP NOT NULL`);
  await pool.query(`ALTER TABLE order_delivery_issues ALTER COLUMN reported_by DROP NOT NULL`);
  await pool.query(`ALTER TABLE seller_reviews
    ALTER COLUMN buyer_id DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS is_automatic boolean NOT NULL DEFAULT false`);
  await pool.query(`CREATE TABLE IF NOT EXISTS marketplace_guest_access (
    token_hash text PRIMARY KEY,
    order_id text NOT NULL REFERENCES marketplace_orders(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE INDEX IF NOT EXISTS marketplace_guest_access_order_idx ON marketplace_guest_access(order_id)`);
  await pool.query(`CREATE TABLE IF NOT EXISTS seller_shipping_profiles (
    member_id text PRIMARY KEY REFERENCES collector_profiles(id) ON DELETE CASCADE,
    return_address jsonb NOT NULL,
    parcel jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
}

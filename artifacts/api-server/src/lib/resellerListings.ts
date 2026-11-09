import { pool } from "@workspace/db";
import { platformFeePerSale } from "@workspace/api-zod/marketplace-policy";

export const PRODUCT_CATEGORIES = ["bucket", "sipper", "pin", "loungefly", "medallion", "ears"] as const;
export type ProductCategory = typeof PRODUCT_CATEGORIES[number];

export function validateResellerItem(input: {
  productCategory?: string; itemTitle?: string | null; bucketId: string; photoSource?: string; saleUnit?: string; itemCount?: number;
}, _memberType?: string | null) {
  const category = input.productCategory ?? "bucket";
  platformFeePerSale(input);
  if (!(PRODUCT_CATEGORIES as readonly string[]).includes(category)) throw new Error("Choose a supported item category.");
  if (category === "bucket") {
    if (!input.bucketId) throw new Error("Choose a bucket from the catalog.");
    return { productCategory: category as ProductCategory, itemTitle: null };
  }
  const title = input.itemTitle?.trim();
  if (!title || title.length > 200) throw new Error("Enter an item title of 1–200 characters.");
  if (input.photoSource !== "upload") throw new Error("Upload your own photos for non-bucket items.");
  return { productCategory: category as ProductCategory, itemTitle: title };
}

// Additive, idempotent compatibility migration. Never create fake catalog buckets.
export async function initializeResellerListings() {
  await pool.query(`ALTER TABLE listings
    ADD COLUMN IF NOT EXISTS product_category text NOT NULL DEFAULT 'bucket',
    ADD COLUMN IF NOT EXISTS item_title text,
    ADD COLUMN IF NOT EXISTS sale_unit text NOT NULL DEFAULT 'single',
    ADD COLUMN IF NOT EXISTS item_count integer NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS quantity_available integer NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS bundle_eligible boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS inventory_version integer NOT NULL DEFAULT 1,
    ALTER COLUMN bucket_id DROP NOT NULL`);
  await pool.query(`ALTER TABLE marketplace_orders
    ADD COLUMN IF NOT EXISTS bundle_items jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS bundle_discount_cents integer NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS stock_reserved boolean NOT NULL DEFAULT false`);
}

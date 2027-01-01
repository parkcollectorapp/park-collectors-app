import { pool } from "@workspace/db";
import { logger } from "./logger";

// Printify print-on-demand fulfillment for the owner's two tee listings.
//
// Scoping rule (load-bearing): every behavior change in the marketplace keys
// off listings.fulfillment_type = 'printify' — set only by the seed script on
// the two tee listings — and off marketplace_orders.fulfillment_policy =
// PRINTIFY_FULFILLMENT_POLICY on the orders those listings produce. Normal
// member listings never touch this code path.

export const PRINTIFY_FULFILLMENT_POLICY = "printify-pod-v1";
export const PRINTIFY_FULFILLMENT_TYPE = "printify";

/** Kill switch: when false, fulfillment records on_hold + an owner-visible
 * error instead of calling Printify (precedent: BUCKET_ANNOUNCE_ENABLED). */
export function printifyFulfillmentEnabled(): boolean {
  return process.env.PRINTIFY_FULFILLMENT_ENABLED?.trim().toLowerCase() !== "false";
}

/** Dry run: fulfillment walks the whole flow and records the exact would-be
 * Printify payload, but never POSTs to Printify and never sends an order to
 * production. Used with Stripe test mode before the first live order. */
export function printifyDryRun(): boolean {
  return process.env.PRINTIFY_DRY_RUN?.trim().toLowerCase() === "true";
}

export function printifyShopId(): string | null {
  const value = process.env.PRINTIFY_SHOP_ID?.trim();
  return value ? value : null;
}

export function printifyConfigured(): boolean {
  return Boolean(process.env.PRINTIFY_API_TOKEN?.trim() && printifyShopId());
}

let initialized = false;

/** Idempotent additive DDL, following the initializeResellerListings pattern:
 * safe to run on every boot, and mirrored by the Drizzle declarations in
 * lib/db/src/schema (listings.fulfillmentType + schema/printify.ts) so
 * Drizzle tooling does not treat the shape as drift. */
export async function initializePrintifyFulfillment() {
  if (initialized) return;
  await pool.query(`ALTER TABLE listings
    ADD COLUMN IF NOT EXISTS fulfillment_type text NOT NULL DEFAULT 'seller_ship'`);
  await pool.query(`CREATE TABLE IF NOT EXISTS printify_products (
    listing_id integer PRIMARY KEY REFERENCES listings(id) ON DELETE CASCADE,
    shop_id text NOT NULL,
    product_id text NOT NULL,
    image_url text NOT NULL,
    shipping_first_cents integer NOT NULL,
    shipping_additional_cents integer NOT NULL
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS printify_variants (
    listing_id integer NOT NULL REFERENCES listings(id) ON DELETE CASCADE,
    size text NOT NULL,
    variant_id integer NOT NULL,
    sort integer NOT NULL DEFAULT 0,
    PRIMARY KEY (listing_id, size)
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS printify_orders (
    order_id text PRIMARY KEY REFERENCES marketplace_orders(id) ON DELETE CASCADE,
    printify_order_id text UNIQUE,
    size text NOT NULL,
    variant_id integer NOT NULL,
    quantity integer NOT NULL DEFAULT 1,
    status text NOT NULL DEFAULT 'awaiting_payment',
    attempts integer NOT NULL DEFAULT 0,
    last_error text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
  await pool.query(`CREATE INDEX IF NOT EXISTS printify_orders_status_idx
    ON printify_orders (status)`);
  initialized = true;
  logger.info(
    { configured: printifyConfigured(), enabled: printifyFulfillmentEnabled(), dryRun: printifyDryRun() },
    "Printify fulfillment initialized",
  );
}

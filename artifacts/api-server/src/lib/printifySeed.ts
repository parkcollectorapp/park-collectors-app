import type { PoolClient } from "@workspace/db";
import type { PrintifyClient } from "./printifyClient";

// Shared seed core for the two Printify print-on-demand tee listings.
// Used by scripts/seedPrintifyTees.ts (manual runs) and by the internal
// printify-setup job (src/lib/printifySetup.ts), so both paths create the
// listings in exactly the same way.
//
// Everything the seed needs beyond the database comes from Printify
// itself: the product variants (so sizes/variant ids always match the
// live Printify product, which matters because the group tee was switched
// from white to black — seed only AFTER that switch so the black variant
// ids are captured) and Printify's own shipping calculator (first-item
// rate, and the additional-item rate derived from a two-item quote).
//
// Idempotent: a product that already has a printify_products row is
// reported as alreadySeeded and left untouched. Both listings are created
// for the owner profile resolved from the admin email. Preconditions fail
// loudly (thrown errors): the owner profile must exist and be
// group-confirmed, and a seller_payout_accounts row must exist (checkout
// still gates on payout readiness for these listings, exactly like every
// other listing).

export const PRINTIFY_SHOP_ID_DEFAULT = "30328968";
export const PRINTIFY_TEE_PRICE = "27.95";
export const PRINTIFY_TEE_QUANTITY_AVAILABLE = 999;

// Both tees are BLACK (Jeremy, Jan 1 2027). The group tee's Printify
// product was originally created on a white shirt and is switched to black
// separately; the variant capture below reads whatever variants the product
// has when this runs, so run it after the switch.
export const PRINTIFY_TEES = [
  {
    productId: "6b381b2c0a58829a600f6b5e",
    title: "Disney Popcorn Bucket Collectors Group Tee",
    expectedColor: "Black",
  },
  {
    productId: "6b381bfb62423777100f89c8",
    title: "The Park Collectors App Tee",
    expectedColor: "Black",
  },
] as const;

const NOTES =
  "Printed to order and shipped by Printify. Choose your size at checkout; " +
  "orders are printed after purchase and ship directly from the print provider.";

/** The seller email the seed resolves, mirroring the seed script and the
 * announcement monitor: POPCORN_ADMIN_EMAIL, falling back to the owner's
 * Gmail. */
export function printifyAdminEmail(): string {
  return (process.env["POPCORN_ADMIN_EMAIL"] ?? "herewegotravel23@gmail.com").toLowerCase();
}

export type PrintifySeedTeeResult = {
  productId: string;
  title: string;
  status: "created" | "alreadySeeded";
  listingId: number;
  variantCount: number;
  shippingFirstCents: number;
  shippingAdditionalCents: number;
};

export type PrintifySeedReport = {
  tees: PrintifySeedTeeResult[];
};

export async function seedPrintifyTees(deps: {
  /** A single connection: reads and the per-tee insert transactions all
   * run on it (the script connects one from the pool; tests pass their
   * temp-table connection). */
  db: PoolClient;
  client: PrintifyClient;
  shopId: string;
  adminEmail: string;
  log?: (message: string) => void;
}): Promise<PrintifySeedReport> {
  const { db, client, shopId } = deps;
  const adminEmail = deps.adminEmail.toLowerCase();
  const log = deps.log ?? (() => {});

  const { rows: [owner] } = await db.query<{ id: string; group_confirmed: boolean }>(
    "SELECT id, group_confirmed FROM collector_profiles WHERE lower(email)=$1", [adminEmail]);
  if (!owner) throw new Error(`No collector profile found for ${adminEmail}.`);
  if (!owner.group_confirmed) throw new Error("The owner profile is not group-confirmed; marketplace listings would be hidden.");
  const { rows: [payout] } = await db.query(
    "SELECT member_id FROM seller_payout_accounts WHERE member_id=$1", [owner.id]);
  if (!payout) throw new Error("No seller_payout_accounts row for the owner — complete seller onboarding first, or checkout will block these listings.");

  const tees: PrintifySeedTeeResult[] = [];
  for (const tee of PRINTIFY_TEES) {
    const { rows: [existing] } = await db.query<{
      listing_id: number; shipping_first_cents: number; shipping_additional_cents: number;
    }>(
      "SELECT listing_id, shipping_first_cents, shipping_additional_cents FROM printify_products WHERE shop_id=$1 AND product_id=$2",
      [shopId, tee.productId]);
    if (existing) {
      const { rows: [count] } = await db.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM printify_variants WHERE listing_id=$1", [existing.listing_id]);
      log(`SKIP ${tee.title}: already seeded as listing ${existing.listing_id}.`);
      tees.push({
        productId: tee.productId,
        title: tee.title,
        status: "alreadySeeded",
        listingId: existing.listing_id,
        variantCount: count?.count ?? 0,
        shippingFirstCents: existing.shipping_first_cents,
        shippingAdditionalCents: existing.shipping_additional_cents,
      });
      continue;
    }
    const product = await client.getProduct(shopId, tee.productId);
    const enabled = product.variants.filter(variant => variant.is_enabled);
    if (!enabled.length) throw new Error(`Printify product ${tee.productId} has no enabled variants.`);
    const colors = new Set(enabled.map(variant => variant.title.split(" / ")[0]?.trim()));
    if (colors.size !== 1 || !colors.has(tee.expectedColor)) {
      throw new Error(
        `Printify product ${tee.productId} variants are ${[...colors].join(", ") || "unknown"}, expected only "${tee.expectedColor}". ` +
        `If the shirt color was just changed in Printify, finish that change first, then re-run.`);
    }
    const variants = enabled
      .map(variant => ({
        size: variant.title.split(" / ").slice(1).join(" / ").trim() || variant.title.trim(),
        variantId: variant.id,
      }))
      .sort((a, b) => a.size.localeCompare(b.size, undefined, { numeric: true }));
    if (variants.some(variant => !variant.size)) throw new Error(`Could not parse a size from a variant of ${tee.productId}.`);
    const imageUrl = product.images.find(image => image.is_default)?.src ?? product.images[0]?.src;
    if (!imageUrl) throw new Error(`Printify product ${tee.productId} has no image.`);

    const lineItem = { product_id: tee.productId, variant_id: variants[0]!.variantId };
    const address = { country: "US", region: "GA", city: "Mansfield", zip: "30055" };
    const standardFor = async (quantity: number) => {
      const methods = await client.calculateShipping(shopId,
        { line_items: [{ ...lineItem, quantity }], address_to: address });
      return methods.find(method => method.id === 1)?.total_shipping ?? null;
    };
    const oneStandard = await standardFor(1);
    const twoStandard = await standardFor(2);
    if (oneStandard == null || twoStandard == null) {
      throw new Error(`Printify returned no standard shipping rate for ${tee.productId}: one=${oneStandard} two=${twoStandard}.`);
    }
    const firstCents = oneStandard;
    const additionalCents = twoStandard - oneStandard;
    if (additionalCents < 0) {
      throw new Error(`Unexpected Printify standard shipping for ${tee.productId}: one=${oneStandard} two=${twoStandard}.`);
    }
    log(`${tee.title}: sizes ${variants.map(v => v.size).join(", ")}; shipping first=${firstCents} additional=${additionalCents} (cents).`);

    try {
      await db.query("BEGIN");
      const { rows: [listing] } = await db.query<{ id: number }>(
        `INSERT INTO listings (
           member_id, bucket_id, type, price, condition, notes, status, quantity_available,
           seller_zip, package_weight_oz, product_category, sale_unit, item_count,
           item_title, listing_title, review_status, review_version, bundle_eligible,
           photo_source, photo_ids, fulfillment_type
         ) VALUES ($1,NULL,'sale',$2,'New',$3,'listed',$4,NULL,NULL,'bucket','single',1,$5,$5,'approved',1,false,'printify','[]'::jsonb,'printify')
         RETURNING id`,
        [owner.id, PRINTIFY_TEE_PRICE, NOTES, PRINTIFY_TEE_QUANTITY_AVAILABLE, tee.title]);
      await db.query(
        `INSERT INTO printify_products (listing_id, shop_id, product_id, image_url, shipping_first_cents, shipping_additional_cents)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [listing.id, shopId, tee.productId, imageUrl, firstCents, additionalCents]);
      for (const [index, variant] of variants.entries()) {
        await db.query(
          "INSERT INTO printify_variants (listing_id, size, variant_id, sort) VALUES ($1,$2,$3,$4)",
          [listing.id, variant.size, variant.variantId, index]);
      }
      await db.query("COMMIT");
      log(`CREATED listing ${listing.id} for ${tee.title} ($${PRINTIFY_TEE_PRICE}, seller ${adminEmail}).`);
      tees.push({
        productId: tee.productId,
        title: tee.title,
        status: "created",
        listingId: listing.id,
        variantCount: variants.length,
        shippingFirstCents: firstCents,
        shippingAdditionalCents: additionalCents,
      });
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
  }
  return { tees };
}

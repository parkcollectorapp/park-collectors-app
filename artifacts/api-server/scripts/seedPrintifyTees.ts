/**
 * Seed the two Printify print-on-demand tee listings into the marketplace.
 *
 * Run from artifacts/api-server after the Printify patch is deployed:
 *   pnpm exec tsx scripts/seedPrintifyTees.ts
 *
 * Requires DATABASE_URL, PRINTIFY_API_TOKEN and PRINTIFY_SHOP_ID in env.
 * Everything it needs beyond that comes from Printify itself: the product
 * variants (so sizes/variant ids always match the live Printify product,
 * which matters because the group tee was switched from white to black —
 * run this AFTER that switch so the black variant ids are captured) and
 * Printify's own shipping calculator (first-item rate, and the
 * additional-item rate derived from a two-item quote).
 *
 * Idempotent: a product that already has a printify_products row is
 * skipped. Both listings are created for the owner profile resolved from
 * POPCORN_ADMIN_EMAIL (falling back to the announcement-monitor default).
 * Preconditions fail loudly: the owner profile must exist and be
 * group-confirmed, and a seller_payout_accounts row must exist (checkout
 * still gates on payout readiness for these listings, exactly like every
 * other listing).
 */
import { pool } from "@workspace/db";
import { createPrintifyClient } from "../src/lib/printifyClient";

const SHOP_ID = process.env["PRINTIFY_SHOP_ID"] ?? "30328968";
const ADMIN_EMAIL = (process.env["POPCORN_ADMIN_EMAIL"] ?? "herewegotravel23@gmail.com").toLowerCase();
const PRICE = "27.95";
const QUANTITY_AVAILABLE = 999;

// Both tees are BLACK (Jeremy, Jan 1 2027). The group tee's Printify
// product was originally created on a white shirt and is switched to black
// separately; the variant capture below reads whatever variants the product
// has when this runs, so run it after the switch.
const TEES = [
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

async function main() {
  const token = process.env["PRINTIFY_API_TOKEN"];
  if (!token) throw new Error("PRINTIFY_API_TOKEN is not set.");
  if (!process.env["DATABASE_URL"]) throw new Error("DATABASE_URL is not set.");
  const client = createPrintifyClient({ token });
  try {
    const { rows: [owner] } = await pool.query<{ id: string; group_confirmed: boolean }>(
      "SELECT id, group_confirmed FROM collector_profiles WHERE lower(email)=$1", [ADMIN_EMAIL]);
    if (!owner) throw new Error(`No collector profile found for ${ADMIN_EMAIL}.`);
    if (!owner.group_confirmed) throw new Error("The owner profile is not group-confirmed; marketplace listings would be hidden.");
    const { rows: [payout] } = await pool.query(
      "SELECT member_id FROM seller_payout_accounts WHERE member_id=$1", [owner.id]);
    if (!payout) throw new Error("No seller_payout_accounts row for the owner — complete seller onboarding first, or checkout will block these listings.");

    for (const tee of TEES) {
      const { rows: [existing] } = await pool.query<{ listing_id: number }>(
        "SELECT listing_id FROM printify_products WHERE shop_id=$1 AND product_id=$2", [SHOP_ID, tee.productId]);
      if (existing) {
        console.log(`SKIP ${tee.title}: already seeded as listing ${existing.listing_id}.`);
        continue;
      }
      const product = await client.getProduct(SHOP_ID, tee.productId);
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
        const methods = await client.calculateShipping(SHOP_ID,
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
      console.log(`${tee.title}: sizes ${variants.map(v => v.size).join(", ")}; shipping first=${firstCents} additional=${additionalCents} (cents).`);

      const tx = await pool.connect();
      try {
        await tx.query("BEGIN");
        const { rows: [listing] } = await tx.query<{ id: number }>(
          `INSERT INTO listings (
             member_id, bucket_id, type, price, condition, notes, status, quantity_available,
             seller_zip, package_weight_oz, product_category, sale_unit, item_count,
             item_title, listing_title, review_status, review_version, bundle_eligible,
             photo_source, photo_ids, fulfillment_type
           ) VALUES ($1,NULL,'sale',$2,'New',$3,'listed',$4,NULL,NULL,'bucket','single',1,$5,$5,'approved',1,false,'printify','[]'::jsonb,'printify')
           RETURNING id`,
          [owner.id, PRICE, NOTES, QUANTITY_AVAILABLE, tee.title]);
        await tx.query(
          `INSERT INTO printify_products (listing_id, shop_id, product_id, image_url, shipping_first_cents, shipping_additional_cents)
           VALUES ($1,$2,$3,$4,$5,$6)`,
          [listing.id, SHOP_ID, tee.productId, imageUrl, firstCents, additionalCents]);
        for (const [index, variant] of variants.entries()) {
          await tx.query(
            "INSERT INTO printify_variants (listing_id, size, variant_id, sort) VALUES ($1,$2,$3,$4)",
            [listing.id, variant.size, variant.variantId, index]);
        }
        await tx.query("COMMIT");
        console.log(`CREATED listing ${listing.id} for ${tee.title} ($${PRICE}, seller ${ADMIN_EMAIL}).`);
      } catch (error) {
        await tx.query("ROLLBACK");
        throw error;
      } finally {
        tx.release();
      }
    }
    console.log("Done. Verify both listings in the marketplace feed before announcing.");
  } finally {
    await pool.end();
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

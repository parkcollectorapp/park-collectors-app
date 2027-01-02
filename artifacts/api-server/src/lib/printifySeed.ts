import type { PoolClient } from "@workspace/db";
import type { PrintifyClient, PrintifyProduct } from "./printifyClient";

// Shared seed core for the two Printify print-on-demand tee listings.
// Used by scripts/seedPrintifyTees.ts (manual runs) and by the internal
// printify-setup job (src/lib/printifySetup.ts), so both paths create the
// listings in exactly the same way.
//
// Everything the seed needs beyond the database comes from Printify
// itself: the product variants (so sizes/variant ids always match the
// live Printify product, which matters because the group tee was switched
// from white to black — seed only AFTER that switch so the black variant
// ids are captured) and US standard shipping rates (see
// captureStandardShipping: Printify's own shipping calculator first, the
// print provider's published catalog shipping profiles as fallback).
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
  /** Which Printify source the rates came from on a fresh create
   * (absent for alreadySeeded, whose rates were captured by the
   * original run and are simply read back). */
  shippingSource?: "calculator" | "catalog-profiles";
};

type CapturedShipping = {
  firstCents: number;
  additionalCents: number;
  source: "calculator" | "catalog-profiles";
};

/**
 * US standard shipping for one tee, from Printify itself — never a
 * hardcoded number. Primary source: Printify's order shipping calculator
 * (first item from a one-item quote; the additional-item rate is the
 * two-item quote minus the one-item quote), quoted to a US address.
 * Fallback, when the calculator yields no standard rate or errors: the
 * print provider's published catalog shipping profiles for the product's
 * blueprint + provider, which state first/additional costs directly —
 * the same rate table the Printify website shows for the product.
 * Fails loudly, naming BOTH sources' outcomes, when neither yields a
 * rate.
 */
async function captureStandardShipping(deps: {
  client: PrintifyClient;
  shopId: string;
  product: PrintifyProduct;
  variantId: number;
  adminEmail: string;
}): Promise<CapturedShipping> {
  const { client, shopId, product, variantId } = deps;
  let calculatorNote: string;
  try {
    // A complete address_to: Printify's calculator documentation treats
    // first_name and address1 as required address fields (the shop
    // check's order create sends the same full shape). This is a quote,
    // not an order — nothing is ever sent to the address.
    const address = {
      first_name: "Park", last_name: "Collectors", email: deps.adminEmail,
      address1: "123 Main St", country: "US", region: "GA", city: "Mansfield", zip: "30055",
    };
    const standardFor = async (quantity: number) => {
      const methods = await client.calculateShipping(shopId,
        { line_items: [{ product_id: product.id, variant_id: variantId, quantity }], address_to: address });
      return methods.find(method => method.id === 1)?.total_shipping ?? null;
    };
    const one = await standardFor(1);
    const two = await standardFor(2);
    if (one != null && two != null && two - one >= 0) {
      return { firstCents: one, additionalCents: two - one, source: "calculator" };
    }
    calculatorNote = `calculator returned no usable standard rate (one=${one} two=${two})`;
  } catch (error) {
    calculatorNote = `calculator failed: ${error instanceof Error ? error.message : String(error)}`;
  }

  let catalogNote: string;
  const blueprintId = product.blueprint_id;
  const printProviderId = product.print_provider_id;
  if (typeof blueprintId !== "number" || typeof printProviderId !== "number") {
    catalogNote = "the product resource carries no blueprint_id/print_provider_id to look the profiles up with";
  } else {
    try {
      const shipping = await client.getProviderShipping(blueprintId, printProviderId);
      const usProfiles = (shipping.profiles ?? []).filter(profile => (profile.countries ?? []).includes("US"));
      // Prefer the profile that names this variant; then a profile with
      // no variant list (it covers every variant); then the first US
      // profile — Printify splits profiles by country group, and the US
      // group is the rate the app charges (US-only shipping in v1).
      const profile =
        usProfiles.find(candidate => (candidate.variant_ids ?? []).includes(variantId)) ??
        usProfiles.find(candidate => !(candidate.variant_ids?.length)) ??
        usProfiles[0];
      const first = profile?.first_item;
      const additional = profile?.additional_items;
      if (profile && typeof first?.cost === "number" && first.cost > 0 &&
          typeof additional?.cost === "number" && additional.cost >= 0 &&
          (first.currency === undefined || first.currency === "USD") &&
          (additional.currency === undefined || additional.currency === "USD")) {
        return { firstCents: first.cost, additionalCents: additional.cost, source: "catalog-profiles" };
      }
      catalogNote = `no usable US profile among ${shipping.profiles?.length ?? 0} catalog profiles ` +
        `for blueprint ${blueprintId} / print provider ${printProviderId}`;
    } catch (error) {
      catalogNote = `catalog profiles failed: ${error instanceof Error ? error.message : String(error)}`;
    }
  }
  throw new Error(
    `Printify returned no standard shipping rate for ${product.id} from either source — ${calculatorNote}; ${catalogNote}.`);
}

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

    const shipping = await captureStandardShipping({
      client, shopId, product, variantId: variants[0]!.variantId, adminEmail,
    });
    const firstCents = shipping.firstCents;
    const additionalCents = shipping.additionalCents;
    log(`${tee.title}: sizes ${variants.map(v => v.size).join(", ")}; shipping first=${firstCents} additional=${additionalCents} (cents, via ${shipping.source}).`);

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
        shippingSource: shipping.source,
      });
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    }
  }
  return { tees };
}

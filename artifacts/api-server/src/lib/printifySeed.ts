import type { PoolClient } from "@workspace/db";
import type { PrintifyClient, PrintifyProduct } from "./printifyClient";

// Shared seed core for the Printify print-on-demand listings: the two
// tees and the trucker hat. Used by scripts/seedPrintifyTees.ts (manual
// runs) and by the internal printify-setup job
// (src/lib/printifySetup.ts), so both paths create the listings in
// exactly the same way. (The seedPrintifyTees name predates the hat and
// is kept so both callers stay untouched.)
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
// reported as alreadySeeded and left untouched. Every listing is created
// for the owner profile resolved from the admin email. Preconditions fail
// loudly (thrown errors): the owner profile must exist and be
// group-confirmed, and a seller_payout_accounts row must exist (checkout
// still gates on payout readiness for these listings, exactly like every
// other listing).

export const PRINTIFY_SHOP_ID_DEFAULT = "30328968";
/** Every seeded product sells at the same $27.95. */
export const PRINTIFY_TEE_PRICE = "27.95";
export const PRINTIFY_TEE_QUANTITY_AVAILABLE = 999;

/** One product the seed knows how to list. */
export type PrintifySeedProduct = {
  productId: string;
  title: string;
  /** Every enabled variant must be this color — the part of the Printify
   * variant title before " / " (or, for a variant titled by size alone,
   * this configured color). The seed refuses to run otherwise. */
  expectedColor: string;
  /** Listing notes; defaults to the tee notes (NOTES below). */
  notes?: string;
  /** Size label stored when a variant title carries no size segment
   * ("Black / S" parses to "S"). A one-size product's single variant
   * can be titled by either segment alone — by color ("Black") or by
   * size ("One size", which is how Printify actually titles the
   * trucker hat's variant); parsePrintifyVariantTitle accepts both.
   * One-size products set this so the checkout picker and the signed
   * shipping quote bind to their single, honest label ("One size")
   * instead of the color name. Tees always carry a size segment, so
   * this never applies to them. */
  fallbackSize?: string;
};

// Both tees are BLACK (Jeremy, Jan 1 2027). The group tee's Printify
// product was originally created on a white shirt and is switched to black
// separately; the variant capture below reads whatever variants the product
// has when this runs, so run it after the switch.
export const PRINTIFY_TEES: readonly PrintifySeedProduct[] = [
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
];

const NOTES =
  "Printed to order and shipped by Printify. Choose your size at checkout; " +
  "orders are printed after purchase and ship directly from the print provider.";

const HAT_NOTES =
  "Printed to order and shipped by Printify. One size; orders are printed " +
  "after purchase and ship directly from the print provider.";

// The trucker hat (Jeremy, Jan 1 2027): OTTO Cap 39-165 foam trucker,
// black, ONE variant (one size), the same $27.95. Printify titles its
// single variant size-first with both segments ("One size / Black");
// fallbackSize records the size label and parsePrintifyVariantTitle
// accepts that pair in either order (and either segment alone),
// taking the color from expectedColor.
export const PRINTIFY_HAT: PrintifySeedProduct = {
  productId: "6b385dac8eded4ff7608694b",
  title: "Disney Popcorn Bucket Collectors Trucker Hat",
  expectedColor: "Black",
  notes: HAT_NOTES,
  fallbackSize: "One size",
};

/** Every product the seed lists: the tees, then the hat. The setup job's
 * shop check still runs against PRINTIFY_TEES[0]; the seed loop and the
 * setup status cover all of these. */
export const PRINTIFY_PRODUCTS: readonly PrintifySeedProduct[] = [...PRINTIFY_TEES, PRINTIFY_HAT];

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
 * US standard shipping for one product, from Printify itself — never a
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
  /** One entry per seeded product, in PRINTIFY_PRODUCTS order — the two
   * tees and the hat. (The field name predates the hat; it is the setup
   * report's established shape and the internal caller reads it as-is.) */
  tees: PrintifySeedTeeResult[];
};

/**
 * Split one Printify variant title into the color and size the seed
 * stores. Printify titles variants "Color / Size" ("Black / S"), but a
 * one-size product's single variant can be titled by either segment
 * alone: by color ("Black", the size then comes from the product's
 * fallbackSize) or by size ("One size", where the color is the
 * product's configured expectedColor). A lone segment equal to
 * fallbackSize is therefore read as the size; any other lone segment
 * is the color, with the size falling back to fallbackSize or, for
 * products without one, the full title (the historical behavior).
 * A fallbackSize product can also carry BOTH segments with the size
 * first — the trucker hat's live title is "One size / Black" (the
 * product page shows Size and Color as separate options, and the API
 * title evidently serializes size-first): when the two segments are
 * exactly the expected color and the fallback size, in either order,
 * they are read as that pair. Any other shape keeps the legacy parse,
 * so a genuinely wrong color in either position ("Red / One size",
 * "One size / Red") still surfaces as a color the caller's validation
 * rejects. Products without a fallbackSize (the tees) always take the
 * legacy parse, unchanged.
 */
function parsePrintifyVariantTitle(
  seedProduct: PrintifySeedProduct,
  title: string,
): { color: string; size: string } {
  const segments = title.split(" / ").map(segment => segment.trim());
  if (segments.length > 1) {
    if (seedProduct.fallbackSize && segments.length === 2 &&
        segments.includes(seedProduct.expectedColor) &&
        segments.includes(seedProduct.fallbackSize)) {
      return { color: seedProduct.expectedColor, size: seedProduct.fallbackSize };
    }
    return {
      color: segments[0] ?? "",
      size: segments.slice(1).join(" / ") || seedProduct.fallbackSize || title.trim(),
    };
  }
  const single = segments[0] ?? "";
  if (seedProduct.fallbackSize && single === seedProduct.fallbackSize) {
    return { color: seedProduct.expectedColor, size: single };
  }
  return { color: single, size: seedProduct.fallbackSize || title.trim() };
}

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
  for (const seedProduct of PRINTIFY_PRODUCTS) {
    const { rows: [existing] } = await db.query<{
      listing_id: number; shipping_first_cents: number; shipping_additional_cents: number;
    }>(
      "SELECT listing_id, shipping_first_cents, shipping_additional_cents FROM printify_products WHERE shop_id=$1 AND product_id=$2",
      [shopId, seedProduct.productId]);
    if (existing) {
      const { rows: [count] } = await db.query<{ count: number }>(
        "SELECT count(*)::int AS count FROM printify_variants WHERE listing_id=$1", [existing.listing_id]);
      log(`SKIP ${seedProduct.title}: already seeded as listing ${existing.listing_id}.`);
      tees.push({
        productId: seedProduct.productId,
        title: seedProduct.title,
        status: "alreadySeeded",
        listingId: existing.listing_id,
        variantCount: count?.count ?? 0,
        shippingFirstCents: existing.shipping_first_cents,
        shippingAdditionalCents: existing.shipping_additional_cents,
      });
      continue;
    }
    const product = await client.getProduct(shopId, seedProduct.productId);
    const enabled = product.variants.filter(variant => variant.is_enabled);
    if (!enabled.length) throw new Error(`Printify product ${seedProduct.productId} has no enabled variants.`);
    const parsed = enabled.map(variant => ({
      ...parsePrintifyVariantTitle(seedProduct, variant.title),
      variantId: variant.id,
    }));
    const colors = new Set(parsed.map(variant => variant.color));
    if (colors.size !== 1 || !colors.has(seedProduct.expectedColor)) {
      throw new Error(
        `Printify product ${seedProduct.productId} variants are ${[...colors].join(", ") || "unknown"}, expected only "${seedProduct.expectedColor}". ` +
        `If the product's color was just changed in Printify, finish that change first, then re-run.`);
    }
    const variants = parsed
      .map(({ size, variantId }) => ({ size, variantId }))
      .sort((a, b) => a.size.localeCompare(b.size, undefined, { numeric: true }));
    if (variants.some(variant => !variant.size)) throw new Error(`Could not parse a size from a variant of ${seedProduct.productId}.`);
    const imageUrl = product.images.find(image => image.is_default)?.src ?? product.images[0]?.src;
    if (!imageUrl) throw new Error(`Printify product ${seedProduct.productId} has no image.`);

    const shipping = await captureStandardShipping({
      client, shopId, product, variantId: variants[0]!.variantId, adminEmail,
    });
    const firstCents = shipping.firstCents;
    const additionalCents = shipping.additionalCents;
    log(`${seedProduct.title}: sizes ${variants.map(v => v.size).join(", ")}; shipping first=${firstCents} additional=${additionalCents} (cents, via ${shipping.source}).`);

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
        [owner.id, PRINTIFY_TEE_PRICE, seedProduct.notes ?? NOTES, PRINTIFY_TEE_QUANTITY_AVAILABLE, seedProduct.title]);
      await db.query(
        `INSERT INTO printify_products (listing_id, shop_id, product_id, image_url, shipping_first_cents, shipping_additional_cents)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [listing.id, shopId, seedProduct.productId, imageUrl, firstCents, additionalCents]);
      for (const [index, variant] of variants.entries()) {
        await db.query(
          "INSERT INTO printify_variants (listing_id, size, variant_id, sort) VALUES ($1,$2,$3,$4)",
          [listing.id, variant.size, variant.variantId, index]);
      }
      await db.query("COMMIT");
      log(`CREATED listing ${listing.id} for ${seedProduct.title} ($${PRINTIFY_TEE_PRICE}, seller ${adminEmail}).`);
      tees.push({
        productId: seedProduct.productId,
        title: seedProduct.title,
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

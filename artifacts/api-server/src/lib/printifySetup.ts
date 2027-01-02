import { pool, type PoolClient } from "@workspace/db";
import { logger } from "./logger";
import { printifyDryRun, printifyFulfillmentEnabled, printifyShopId } from "./printify";
import { getPrintifyClient, type PrintifyClient } from "./printifyClient";
import { PRINTIFY_TEES, printifyAdminEmail, seedPrintifyTees, type PrintifySeedReport } from "./printifySeed";

// One-time Printify setup, run from inside the deployed API (which already
// holds PRINTIFY_API_TOKEN and the production DATABASE_URL) through the
// internal printify-setup job — no server shell needed. The run performs,
// in order:
//   1. a shop check: create one throwaway Printify order for the group
//      tee and cancel it immediately, proving the Wix-connected shop
//      accepts API orders before anything depends on it;
//   2. the tee seed (src/lib/printifySeed.ts, shared with
//      scripts/seedPrintifyTees.ts).
// A refused shop check stops the run before the seed; a created order
// whose cancellation fails stops it too and names the Printify order id,
// because that order is real until someone cancels it in Printify.

export type PrintifySetupProductStatus = {
  productId: string;
  title: string;
  seeded: boolean;
  listingId: number | null;
};

export type PrintifySetupStatus = {
  ready: boolean;
  printifyConfigured: boolean;
  tokenPresent: boolean;
  shopIdPresent: boolean;
  fulfillmentEnabled: boolean;
  dryRun: boolean;
  products: PrintifySetupProductStatus[];
};

export async function buildPrintifySetupStatus(
  db: PoolClient,
  env: { tokenPresent: boolean; shopIdPresent: boolean; fulfillmentEnabled: boolean; dryRun: boolean },
): Promise<PrintifySetupStatus> {
  const { rows } = await db.query<{ product_id: string; listing_id: number }>(
    "SELECT product_id, listing_id FROM printify_products WHERE product_id = ANY($1)",
    [PRINTIFY_TEES.map(tee => tee.productId)]);
  const listingByProduct = new Map(rows.map(row => [row.product_id, row.listing_id]));
  const products = PRINTIFY_TEES.map(tee => ({
    productId: tee.productId,
    title: tee.title,
    seeded: listingByProduct.has(tee.productId),
    listingId: listingByProduct.get(tee.productId) ?? null,
  }));
  return {
    ready: env.tokenPresent && env.shopIdPresent,
    printifyConfigured: env.tokenPresent && env.shopIdPresent,
    tokenPresent: env.tokenPresent,
    shopIdPresent: env.shopIdPresent,
    fulfillmentEnabled: env.fulfillmentEnabled,
    dryRun: env.dryRun,
    products,
  };
}

export async function getPrintifySetupStatus(): Promise<PrintifySetupStatus> {
  const db = await pool.connect();
  try {
    return await buildPrintifySetupStatus(db, {
      tokenPresent: Boolean(process.env.PRINTIFY_API_TOKEN?.trim()),
      shopIdPresent: Boolean(printifyShopId()),
      fulfillmentEnabled: printifyFulfillmentEnabled(),
      dryRun: printifyDryRun(),
    });
  } finally {
    db.release();
  }
}

export type PrintifySetupShopCheck = {
  attempted: boolean;
  accepted: boolean;
  printifyOrderId: string | null;
  externalId: string | null;
  cancelled: boolean;
  error: string | null;
};

export type PrintifySetupReport = {
  status:
    | "ok"
    | "not_configured"
    | "dry_run_enabled"
    | "shop_check_refused"
    | "shop_check_cancellation_failed"
    | "seed_failed";
  shopCheck: PrintifySetupShopCheck | null;
  seed: PrintifySeedReport | null;
  seedError: string | null;
};

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function performPrintifySetup(deps: {
  db: PoolClient;
  client: PrintifyClient;
  shopId: string;
  adminEmail: string;
  dryRun: boolean;
  now?: () => number;
  log?: (message: string) => void;
}): Promise<PrintifySetupReport> {
  const { db, client, shopId } = deps;
  if (deps.dryRun) {
    // Fail safe, like fulfillment: while PRINTIFY_DRY_RUN is on, nothing
    // may place a real Printify order — and the shop check is one.
    return { status: "dry_run_enabled", shopCheck: null, seed: null, seedError: null };
  }

  // 1. Shop check: one throwaway order on the group tee, cancelled
  // immediately. The shop's approval is "Automatically (24 hours)", so a
  // created order cannot reach production for 24 hours even before the
  // cancel lands.
  const groupTee = PRINTIFY_TEES[0];
  const externalId = `pca-shop-check-${Math.floor((deps.now ?? Date.now)() / 1000)}`;
  const shopCheck: PrintifySetupShopCheck = {
    attempted: true, accepted: false, printifyOrderId: null, externalId, cancelled: false, error: null,
  };
  let printifyOrderId: string;
  try {
    const product = await client.getProduct(shopId, groupTee.productId);
    const variant = product.variants.find(candidate =>
      candidate.is_enabled && candidate.title.split(" / ")[0]?.trim() === groupTee.expectedColor);
    if (!variant) {
      throw new Error(
        `Printify product ${groupTee.productId} has no enabled ${groupTee.expectedColor} variant for the shop check.`);
    }
    const order = await client.createOrder(shopId, {
      external_id: externalId,
      label: "Park Collectors App Printify shop check",
      line_items: [{ product_id: groupTee.productId, variant_id: variant.id, quantity: 1 }],
      shipping_method: 1, // Standard
      send_shipping_notification: false,
      address_to: {
        first_name: "Shop",
        last_name: "Check",
        email: deps.adminEmail,
        country: "US",
        region: "NY",
        city: "New York",
        address1: "123 Main St",
        zip: "10001",
      },
    });
    printifyOrderId = order.id;
  } catch (error) {
    shopCheck.error = errorText(error);
    return { status: "shop_check_refused", shopCheck, seed: null, seedError: null };
  }
  shopCheck.accepted = true;
  shopCheck.printifyOrderId = printifyOrderId;
  try {
    await client.cancelOrder(shopId, printifyOrderId);
    shopCheck.cancelled = true;
  } catch (error) {
    // The order exists and will auto-approve in 24 hours unless a human
    // cancels it in Printify — the report names it so that cannot be
    // missed, and the seed does not run.
    shopCheck.error = errorText(error);
    return { status: "shop_check_cancellation_failed", shopCheck, seed: null, seedError: null };
  }

  // 2. Seed (idempotent — an already-seeded shop reports its listings).
  try {
    const seed = await seedPrintifyTees({
      db, client, shopId, adminEmail: deps.adminEmail, log: deps.log,
    });
    return { status: "ok", shopCheck, seed, seedError: null };
  } catch (error) {
    return { status: "seed_failed", shopCheck, seed: null, seedError: errorText(error) };
  }
}

export async function runPrintifySetup(): Promise<PrintifySetupReport> {
  const client = getPrintifyClient();
  const shopId = printifyShopId();
  if (!client || !shopId) {
    return { status: "not_configured", shopCheck: null, seed: null, seedError: null };
  }
  const db = await pool.connect();
  try {
    return await performPrintifySetup({
      db,
      client,
      shopId,
      adminEmail: printifyAdminEmail(),
      dryRun: printifyDryRun(),
      log: message => logger.info(message),
    });
  } finally {
    db.release();
  }
}

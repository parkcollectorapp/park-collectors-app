import type { PoolClient } from "@workspace/db";
import { MarketplaceError } from "./marketplacePolicy";
import { logger } from "./logger";
import {
  PrintifyApiError,
  type PrintifyAddressTo,
  type PrintifyCreateOrderRequest,
  type PrintifyClient,
  type PrintifyOrder,
} from "./printifyClient";

// Printify fulfillment steps for print-on-demand orders. The orchestration
// (when to call these, when to release funds) lives on the Marketplace class
// in marketplace.ts; everything here is either data access, a pure mapping,
// or a single Printify-side step, so it can be unit-tested with an injected
// fake PrintifyClient and no Stripe involvement.

type SqlClient = Pick<PoolClient, "query">;

/**
 * The app keeps an extra $1.00 per shirt on Printify-fulfilled orders
 * (owner's direction, Jan 1, 2027), on top of the standard marketplace
 * fees ($5.00 per item + 2.99% + $0.30). Checkout folds it into the
 * order's platform fee — see withPrintifyAppFee — so the recorded fee
 * breakdown and the purchase-time payout (which releases net_cents)
 * both reflect it. Seller-shipped orders never pass through that code.
 */
export const PRINTIFY_APP_FEE_CENTS_PER_ITEM = 100;

/**
 * Add the per-shirt app fee to a Printify order's checkout amounts:
 * platform fee and total fee grow by $1.00 × quantity, net drops by the
 * same. Pure and total-preserving (gross never changes — the buyer pays
 * the same; the seller's payout is what shrinks). The quantity is the
 * number of shirts on the order, i.e. the printify_orders quantity the
 * checkout snapshots.
 */
export function withPrintifyAppFee<T extends { platformFeeCents: number; feeCents: number; netCents: number }>(
  amounts: T, quantity: number,
): T {
  if (!Number.isSafeInteger(quantity) || quantity < 1)
    throw new MarketplaceError("A print-on-demand order must contain at least one shirt.", 400);
  const appFeeCents = PRINTIFY_APP_FEE_CENTS_PER_ITEM * quantity;
  const netCents = amounts.netCents - appFeeCents;
  if (netCents <= 0)
    throw new MarketplaceError("The sale total must cover the platform fee, the per-shirt app fee and the processing fee.", 400);
  return { ...amounts,
    platformFeeCents: amounts.platformFeeCents + appFeeCents,
    feeCents: amounts.feeCents + appFeeCents,
    netCents };
}

export type PrintifyProductRow = {
  listing_id: number;
  shop_id: string;
  product_id: string;
  image_url: string;
  shipping_first_cents: number;
  shipping_additional_cents: number;
};

export type PrintifyVariantRow = {
  listing_id: number;
  size: string;
  variant_id: number;
  sort: number;
};

export type PrintifyOrderRow = {
  order_id: string;
  printify_order_id: string | null;
  size: string;
  variant_id: number;
  quantity: number;
  status: string;
  attempts: number;
  last_error: string | null;
};

export type PrintifyOrderContext = {
  id: string;
  state: string;
  transfer_id: string | null;
  listing_id: number | null;
  buyer_id: string | null;
  buyer_email: string | null;
  shipping_details: {
    name: string;
    address: {
      line1: string;
      line2?: string;
      city: string;
      state: string;
      postal_code: string;
      country: string;
    };
  } | null;
};

export async function getPrintifyProduct(sql: SqlClient, listingId: number): Promise<PrintifyProductRow | null> {
  const { rows: [row] } = await sql.query<PrintifyProductRow>(
    "SELECT * FROM printify_products WHERE listing_id=$1", [listingId]);
  return row ?? null;
}

export async function getPrintifyVariants(sql: SqlClient, listingId: number): Promise<PrintifyVariantRow[]> {
  const { rows } = await sql.query<PrintifyVariantRow>(
    "SELECT * FROM printify_variants WHERE listing_id=$1 ORDER BY sort,size", [listingId]);
  return rows;
}

export async function getPrintifyOrderRow(sql: SqlClient, orderId: string): Promise<PrintifyOrderRow | null> {
  const { rows: [row] } = await sql.query<PrintifyOrderRow>(
    "SELECT * FROM printify_orders WHERE order_id=$1", [orderId]);
  return row ?? null;
}

export async function updatePrintifyOrder(sql: SqlClient, orderId: string, patch: {
  printifyOrderId?: string;
  status?: string;
  lastError?: string | null;
  bumpAttempts?: boolean;
}) {
  await sql.query(
    `UPDATE printify_orders SET
       printify_order_id=COALESCE($2, printify_order_id),
       status=COALESCE($3, status),
       last_error=CASE WHEN $6 THEN $4 ELSE last_error END,
       attempts=attempts + $5,
       updated_at=now()
     WHERE order_id=$1`,
    [orderId, patch.printifyOrderId ?? null, patch.status ?? null,
     patch.lastError ?? null, patch.bumpAttempts ? 1 : 0, patch.lastError !== undefined],
  );
}

/**
 * Snapshot the buyer's size choice onto a companion printify_orders row, in
 * the same transaction that inserts the marketplace order. The variant id is
 * resolved from printify_variants now so a later variant-map edit can never
 * change what this order produces.
 */
export async function snapshotPrintifyOrder(sql: SqlClient, input: {
  orderId: string; listingId: number; size: string; quantity: number;
}) {
  const variants = await getPrintifyVariants(sql, input.listingId);
  const variant = variants.find(row => row.size === input.size);
  if (!variant) {
    throw new MarketplaceError(
      `Choose a size for this print-on-demand item (${variants.map(row => row.size).join(", ") || "no sizes configured"}).`, 400);
  }
  await sql.query(
    `INSERT INTO printify_orders (order_id, size, variant_id, quantity, status)
     VALUES ($1,$2,$3,$4,'awaiting_payment')
     ON CONFLICT (order_id) DO NOTHING`,
    [input.orderId, input.size, variant.variant_id, input.quantity]);
}

/** Split the verified shipping name the way Printify's address_to requires. */
export function printifyAddressTo(
  shippingDetails: NonNullable<PrintifyOrderContext["shipping_details"]>,
  email: string,
  phone?: string | null,
): PrintifyAddressTo {
  const parts = shippingDetails.name.trim().split(/\s+/).filter(Boolean);
  const firstName = parts[0] ?? "Customer";
  const lastName = parts.slice(1).join(" ") || firstName;
  const address = shippingDetails.address;
  return {
    first_name: firstName,
    last_name: lastName,
    email,
    ...(phone?.trim() ? { phone: phone.trim() } : {}),
    country: address.country,
    region: address.state,
    city: address.city,
    address1: address.line1,
    ...(address.line2?.trim() ? { address2: address.line2.trim() } : {}),
    zip: address.postal_code,
  };
}

export function buildPrintifyOrderRequest(input: {
  order: PrintifyOrderContext;
  product: PrintifyProductRow;
  variantId: number;
  quantity: number;
  email: string;
  phone?: string | null;
}): PrintifyCreateOrderRequest {
  if (!input.order.shipping_details) {
    throw new MarketplaceError("The paid order has no verified delivery address for Printify.", 409);
  }
  return {
    external_id: `pca-${input.order.id}`,
    label: `Park Collectors App order ${input.order.id.slice(0, 8)}`,
    line_items: [{ product_id: input.product.product_id, variant_id: input.variantId, quantity: input.quantity }],
    shipping_method: 1, // Standard
    send_shipping_notification: true,
    address_to: printifyAddressTo(input.order.shipping_details, input.email, input.phone),
  };
}

/** Map Printify's order status vocabulary onto printify_orders.status. */
export function mapPrintifyStatus(status: string): string {
  switch (status) {
    case "pending": return "on_hold";
    case "in-production": return "in_production";
    case "fulfilled": return "fulfilled";
    case "shipped": return "shipped";
    case "delivered": return "delivered";
    case "canceled": return "canceled";
    default: return "on_hold";
  }
}

/** A send-to-production failure caused by Printify billing (no payment
 * method / insufficient balance) is not retryable until the owner fixes
 * Printify billing, so it gets its own terminal-until-fixed status. */
export function isPrintifyPaymentError(error: unknown): boolean {
  return error instanceof PrintifyApiError &&
    [400, 402, 422].includes(error.status) &&
    /payment|balance|billing|funds|credit card|invoice/i.test(error.body);
}

export function isPrintifyClientError(error: unknown): boolean {
  return error instanceof PrintifyApiError && error.status >= 400 && error.status < 500;
}

export type EnsureOrderResult =
  | { kind: "exists"; printifyOrderId: string }
  | { kind: "created" | "adopted"; printifyOrderId: string };

/**
 * Create the Printify order for a paid app order, or adopt the one a
 * previous attempt already created. Idempotency: the stored
 * printify_order_id wins; otherwise external_id = 'pca-<order uuid>' makes
 * a duplicate create answer 409, and we adopt by looking the external_id up.
 */
export async function ensurePrintifyOrder(
  client: PrintifyClient, shopId: string, sql: SqlClient,
  row: PrintifyOrderRow, request: PrintifyCreateOrderRequest,
): Promise<EnsureOrderResult> {
  if (row.printify_order_id) return { kind: "exists", printifyOrderId: row.printify_order_id };
  await updatePrintifyOrder(sql, row.order_id, { status: "creating", bumpAttempts: true });
  try {
    const created = await client.createOrder(shopId, request);
    await updatePrintifyOrder(sql, row.order_id, { printifyOrderId: created.id, status: "on_hold", lastError: null });
    return { kind: "created", printifyOrderId: created.id };
  } catch (error) {
    if (error instanceof PrintifyApiError && error.status === 409) {
      const existing = await client.findOrderByExternalId(shopId, request.external_id);
      if (existing) {
        await updatePrintifyOrder(sql, row.order_id, { printifyOrderId: existing.id, status: "on_hold", lastError: null });
        return { kind: "adopted", printifyOrderId: existing.id };
      }
    }
    throw error;
  }
}

export type SendToProductionResult =
  | { kind: "sent"; status: string; order: PrintifyOrder }
  | { kind: "payment_required"; order: PrintifyOrder | null };

/**
 * Send a held Printify order to production, then confirm by re-reading it.
 * Printify accepts the send call but leaves the order pending when it cannot
 * charge the account's payment method or balance; that still-pending state
 * is reported as payment_required rather than retried blindly.
 */
export async function sendPrintifyOrderToProduction(
  client: PrintifyClient, shopId: string, printifyOrderId: string,
): Promise<SendToProductionResult> {
  const before = await client.getOrder(shopId, printifyOrderId);
  const beforeStatus = mapPrintifyStatus(before.status);
  if (beforeStatus !== "on_hold") return { kind: "sent", status: beforeStatus, order: before };
  try {
    await client.sendToProduction(shopId, printifyOrderId);
  } catch (error) {
    if (isPrintifyPaymentError(error)) return { kind: "payment_required", order: null };
    throw error;
  }
  const after = await client.getOrder(shopId, printifyOrderId);
  const afterStatus = mapPrintifyStatus(after.status);
  if (afterStatus === "on_hold") return { kind: "payment_required", order: after };
  return { kind: "sent", status: afterStatus, order: after };
}

/**
 * Mirror a Printify order's status and first shipment onto the app order so
 * the buyer's existing tracking page works unchanged. Only fills fields that
 * are still empty — owner tracking corrections are never overwritten, and
 * the marketplace order state is deliberately untouched (a Printify order
 * is already 'released' by the time it ships).
 */
export async function syncPrintifyOrderStatus(
  sql: SqlClient, client: PrintifyClient, shopId: string, orderId: string,
): Promise<string | null> {
  const row = await getPrintifyOrderRow(sql, orderId);
  if (!row?.printify_order_id) return null;
  const remote = await client.getOrder(shopId, row.printify_order_id);
  const status = mapPrintifyStatus(remote.status);
  await updatePrintifyOrder(sql, orderId, { status, lastError: null });
  const shipment = remote.shipments?.find(s => s.tracking_number) ?? remote.shipments?.[0];
  if (shipment?.tracking_number) {
    await sql.query(
      `UPDATE marketplace_orders SET
         carrier=COALESCE(carrier,$2), tracking_number=COALESCE(tracking_number,$3),
         shipped_at=COALESCE(shipped_at, now())
       WHERE id=$1`,
      [orderId, shipment.carrier ?? null, shipment.tracking_number]);
  }
  if (status === "delivered") {
    await sql.query(
      "UPDATE marketplace_orders SET delivered_at=COALESCE(delivered_at, now()) WHERE id=$1", [orderId]);
  }
  logger.debug({ orderId, printifyStatus: status }, "Printify order status synced");
  return status;
}

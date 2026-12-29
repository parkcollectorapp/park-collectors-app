import type { PoolClient } from "@workspace/db";
import { EasyPostLabels, EasyPostLabelError, type LabelProvider, type LabelParcel, type LabelAddress, type LabelRate, type EasyPostShipment } from "./easyPostLabels";
import { MarketplaceError } from "./marketplacePolicy";
import { usZip, normalizeCountry, normalizePostalCode } from "./marketplaceShipping";
import { SHIPPING_CONFIG } from "./shippingConfig";

type Sql = Pick<PoolClient, "query">;
type LabelQuote = { shipmentId: string; rates: LabelRate[]; testMode: boolean; shippingCollectedCents: number; netBeforePostageCents: number; parcel: LabelParcel };
type LabelOrder = {
  id: string; seller_id: string; state: string; charge_id: string | null; refund_id: string | null; transfer_id: string | null;
  seller_zip: string; listing_seller_id: string; net_cents: number; shipping_cents: number; gross_cents: number;
  bucket_name: string; item_cents: number;
  shipping_details: { name?: string; address?: { line1?: string; line2?: string; city?: string; state?: string; postal_code?: string; country?: string } } | null;
  shipping_quote: { parcel?: LabelParcel; postalCode?: string } | null;
  label_state: string | null; label_quote: LabelQuote | null; label_shipment_id: string | null; label_rate_id: string | null; label_purchased_at: Date | null;
};
type VerifyPayment = (order: Pick<LabelOrder, "charge_id" | "gross_cents">) => Promise<boolean>;

async function getOrder(sql: Sql, id: string, actor: string, admin: boolean) {
  const { rows: [order] } = await sql.query<LabelOrder>(`SELECT o.*,l.seller_zip,l.member_id AS listing_seller_id FROM marketplace_orders o
    JOIN listings l ON l.id=o.listing_id WHERE o.id=$1`, [id]);
  if (!order || (!admin && order.seller_id !== actor)) throw new MarketplaceError("Only the seller or owner can manage shipping labels.", 403);
  if (order.state !== "paid" || order.refund_id || order.transfer_id || !order.charge_id)
    throw new MarketplaceError("Labels can only be purchased for paid, unshipped orders.", 409);
  return order;
}
function address(value: LabelAddress) {
  if (!value || [value.name, value.line1, value.city, value.state].some(part => typeof part !== "string" || !part.trim() || part.length > 200)
    || !/^[a-zA-Z]{2}$/.test(value.state) || value.country !== "US" || (value.line2?.length ?? 0) > 200)
    throw new MarketplaceError("Enter a complete US return address.", 400);
  usZip(value.postalCode);
  return { ...value, name: value.name.trim(), line1: value.line1.trim(), city: value.city.trim(), state: value.state.toUpperCase() };
}
/**
 * Buyer delivery address stored on the paid order. Sellers always ship from a
 * US address, but buyers may be anywhere: US addresses keep the strict
 * state/ZIP rules, other countries use their own postal formats and a
 * free-form state/province/region.
 */
function deliveryAddress(value: LabelAddress) {
  if (!value || [value.name, value.line1, value.city, value.state].some(part => typeof part !== "string" || !part.trim() || part.length > 200)
    || (value.line2?.length ?? 0) > 200)
    throw new MarketplaceError("This order's delivery address is incomplete. Ask the owner to review it.", 409);
  const country = normalizeCountry(value.country);
  const postalCode = normalizePostalCode(value.postalCode, country);
  const state = country === "US" ? value.state.toUpperCase() : value.state.trim();
  if (country === "US" && !/^[A-Z]{2}$/.test(state))
    throw new MarketplaceError("This order's delivery address needs owner review.", 409);
  return { ...value, name: value.name.trim(), line1: value.line1.trim(), city: value.city.trim(), state, postalCode, country };
}
function parcel(value: LabelParcel) {
  if (!value || [value.weightOz,value.length,value.width,value.height].some(part => !Number.isFinite(part)) || value.weightOz < 1 || value.weightOz > 1120
    || [value.length, value.width, value.height].some(part => part < 1 || part > 48))
    throw new MarketplaceError("Use 1–1,120 ounces and package dimensions between 1 and 48 inches.", 400);
  return value;
}
function assertMode(shipment: EasyPostShipment, live: boolean) {
  if (!["test", "production"].includes(shipment.mode) || (shipment.mode === "production") !== live)
    throw new MarketplaceError("EasyPost and this payment must use matching live/test modes. No label purchase was started.", 409);
}
function cents(rate: { rate: string; currency: string }) {
  if (rate.currency?.toUpperCase() !== "USD" || !/^\d+(\.\d{1,2})?$/.test(rate.rate))
    throw new MarketplaceError("EasyPost returned an unsupported postage amount.", 409);
  const amount = Math.round(Number(rate.rate) * 100);
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new MarketplaceError("EasyPost returned an invalid postage amount.", 409);
  return amount;
}

// The caller holds the same session advisory lock used by checkout/order actions.
export async function quoteOrderLabel(
  sql: Sql, id: string, actor: string, admin: boolean, input: { fromAddress: LabelAddress; parcel?: LabelParcel },
  verifyPayment: VerifyPayment, provider: LabelProvider = new EasyPostLabels(),
): Promise<LabelQuote> {
  const order = await getOrder(sql, id, actor, admin);
  if (["buying", "review", "purchased"].includes(order.label_state ?? "")) throw new MarketplaceError("Check the existing label purchase; do not create another shipment.", 409);
  const from = address(input.fromAddress);
  if (order.seller_id === order.listing_seller_id && usZip(from.postalCode) !== usZip(order.seller_zip))
    throw new MarketplaceError("The return ZIP must match the listing's ship-from ZIP.", 400);
  const details = order.shipping_details;
  if (!details?.name || !details.address) throw new MarketplaceError("This order has no verified delivery address. Ask the owner to review it.", 409);
  const to = deliveryAddress({ name: details.name, line1: details.address.line1 ?? "", line2: details.address.line2,
    city: details.address.city ?? "", state: details.address.state ?? "", postalCode: details.address.postal_code ?? "", country: details.address.country ?? "" });
  if (order.shipping_quote?.postalCode && to.postalCode !== order.shipping_quote.postalCode)
    throw new MarketplaceError("The order's delivery postal code needs owner review.", 409);
  const box = parcel(input.parcel ?? order.shipping_quote?.parcel ?? SHIPPING_CONFIG.defaultParcel);
  const live = await verifyPayment(order);
  const customs = to.country !== "US"
    ? { description: order.bucket_name || "Collectible popcorn bucket", valueCents: order.item_cents, signer: from.name }
    : undefined;
  const shipment = await provider.create(id, from, to, box, customs);
  assertMode(shipment, live);
  if (!shipment.id?.startsWith("shp_") || shipment.reference !== id || shipment.postage_label)
    throw new MarketplaceError("EasyPost returned an unexpected shipment. No purchase was started.", 409);
  const rates = (shipment.rates ?? []).filter(rate => rate.currency?.toUpperCase() === "USD").map(rate => ({
    id: rate.id, carrier: rate.carrier, service: rate.service, cents: cents(rate), deliveryDays: rate.delivery_days ?? null,
  })).sort((a, b) => a.cents - b.cents);
  if (!rates.length) throw new MarketplaceError("No postage services are available for these addresses and package.", 409);
  const quote = { shipmentId: shipment.id, rates, testMode: !live, parcel: box, shippingCollectedCents: order.shipping_cents, netBeforePostageCents: order.net_cents };
  await sql.query(`UPDATE marketplace_orders SET label_state='quoted',label_shipment_id=$2,label_quote=$3,
    label_rate_id=NULL,label_message=NULL WHERE id=$1`, [id, shipment.id, JSON.stringify(quote)]);
  return quote;
}

async function finishPurchase(sql: Sql, order: LabelOrder, shipment: EasyPostShipment, live: boolean) {
  assertMode(shipment, live);
  const rate = shipment.selected_rate;
  const accepted = order.label_quote?.rates.find(value => value.id === order.label_rate_id);
  const url = shipment.postage_label?.label_pdf_url ?? shipment.postage_label?.label_url;
  if (shipment.id !== order.label_shipment_id || shipment.reference !== order.id || !rate || rate.id !== accepted?.id
    || cents(rate) !== accepted.cents || !url || !shipment.tracking_code || shipment.refund_status)
    throw new MarketplaceError("The label purchase needs owner review before funds can be released.", 409);
  let parsed: URL;
  try { parsed = new URL(url); } catch { throw new MarketplaceError("The label download needs owner review.", 409); }
  if (parsed.protocol !== "https:" || accepted.cents > order.net_cents)
    throw new MarketplaceError("The purchased label or payout amount needs owner review.", 409);
  // Persist the label, tracking and exact postage deduction in one statement.
  // Buying postage does NOT claim the parcel has been physically shipped.
  await sql.query(`UPDATE marketplace_orders SET label_state='purchased',label_url=$2,
    label_purchased_at=now(),postage_cents=$3,net_cents=net_cents-$3,
    carrier=$4,tracking_number=$5,label_message=NULL
    WHERE id=$1 AND label_purchased_at IS NULL`, [order.id, url, accepted.cents, rate.carrier, shipment.tracking_code]);
}

export async function buyOrderLabel(
  sql: Sql, id: string, actor: string, admin: boolean, input: { shipmentId: string; rateId: string },
  verifyPayment: VerifyPayment, provider: LabelProvider = new EasyPostLabels(),
) {
  const order = await getOrder(sql, id, actor, admin);
  if (order.label_purchased_at && order.label_state === "purchased") return;
  if (!order.label_quote || input.shipmentId !== order.label_shipment_id) throw new MarketplaceError("Calculate label postage for this order first.", 409);
  const previousAttempt = ["buying", "review"].includes(order.label_state ?? "");
  const chosen = order.label_quote.rates.find(rate => rate.id === input.rateId);
  if (!chosen || chosen.cents > order.net_cents || (previousAttempt && input.rateId !== order.label_rate_id))
    throw new MarketplaceError("Choose a quoted service covered by the seller's remaining payout.", 409);
  const live = await verifyPayment(order);
  const shipment = await provider.retrieve(input.shipmentId);
  assertMode(shipment, live);
  if (shipment.reference !== id || shipment.id !== order.label_shipment_id) throw new MarketplaceError("Shipment does not belong to this order.", 409);
  if (shipment.postage_label) {
    try {
      await finishPurchase(sql, { ...order, label_rate_id: order.label_rate_id ?? input.rateId }, shipment, live);
    } catch (error) {
      await sql.query("UPDATE marketplace_orders SET label_state='review',label_rate_id=$2,label_message=$3 WHERE id=$1 AND label_purchased_at IS NULL",
        [id, order.label_rate_id ?? input.rateId, "The existing label needs owner review; a second purchase is blocked."]);
      throw error;
    }
    return;
  }
  if (previousAttempt) throw new MarketplaceError("EasyPost has not confirmed the earlier label purchase. Check status again or contact the owner; a second purchase is blocked.", 409);
  if (!shipment.rates?.some(rate => rate.id === chosen.id && cents(rate) === chosen.cents))
    throw new MarketplaceError("Postage changed. Calculate label postage again before buying.", 409);
  // Commit purchase intent BEFORE calling EasyPost. After an uncertain response,
  // future requests retrieve this exact shipment rather than buying it again.
  await sql.query("UPDATE marketplace_orders SET label_state='buying',label_rate_id=$2,label_message=NULL WHERE id=$1", [id, input.rateId]);
  try {
    const purchased = await provider.buy(input.shipmentId, input.rateId);
    await finishPurchase(sql, { ...order, label_rate_id: input.rateId }, purchased, live);
  } catch (error) {
    const rejected = error instanceof EasyPostLabelError && error.rejectedBeforePurchase;
    const message = rejected ? error.message : "Purchase outcome is not confirmed. Check label status; do not buy another label.";
    await sql.query("UPDATE marketplace_orders SET label_state=$2,label_message=$3 WHERE id=$1 AND label_purchased_at IS NULL",
      [id, rejected ? "quoted" : "review", message]);
    throw new MarketplaceError(message, 503);
  }
}

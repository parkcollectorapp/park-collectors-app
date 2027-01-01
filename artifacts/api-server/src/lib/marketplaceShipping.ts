import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { SHIPPING_CONFIG as config } from "./shippingConfig";
import { MarketplaceError } from "./marketplacePolicy";

type ShippingListing = { id: number; bucket_id: string | null; price: string | number; seller_zip: string | null; package_weight_oz: string | number | null; product_category?: string; sale_unit?: string; item_count?: number; shipping_parcel?: ShippingQuote["parcel"] };
export type SellerParcel = ShippingQuote["parcel"];
export type DeliveryAddress = { name: string; line1: string; line2?: string; city: string; state: string; postalCode: string; country: string };
export type ShippingQuote = {
  listingId: number; buyerId: string; fingerprint: string; postalCode: string; country: string;
  shippingCents: number; estimated: boolean; testRate: boolean; label: string; expiresAt: number;
  parcel: { weightOz: number; length: number; width: number; height: number };
  // Printify listings only: the buyer's chosen size, carried inside the
  // HMAC-signed quote payload so it cannot be swapped between quote and
  // checkout (checkout requires the request size to match it exactly).
  variantSize?: string;
};
/** Apply the seller's saved box profile consistently to both quote and checkout. */
export function applySellerParcel<T extends ShippingListing>(
  listing: T,
  rows: Array<Pick<ShippingListing, "package_weight_oz"> & { id?: number }>,
  sellerParcel: SellerParcel,
  quantities?: Record<string, number>,
): T {
  const parcels = rows.map((row, index) => {
    const rowId = row.id === undefined ? String(index) : String(row.id);
    const quantity = quantities?.[rowId] ?? 1;
    return {
      ...sellerParcel,
      weightOz: Number(row.package_weight_oz ?? sellerParcel.weightOz) * quantity,
      height: sellerParcel.height * quantity,
    };
  });
  const parcel = parcels.length === 1
    ? parcels[0]!
    : {
        weightOz: parcels.reduce((sum, value) => sum + value.weightOz, 0),
        length: Math.max(...parcels.map(value => value.length)),
        width: Math.max(...parcels.map(value => value.width)),
        height: parcels.reduce((sum, value) => sum + value.height, 0),
      };
  return { ...listing, package_weight_oz: parcel.weightOz, shipping_parcel: parcel };
}
const signingKey = process.env.SESSION_SECRET || randomBytes(32).toString("hex");
export function usZip(value: string) {
  const zip = value?.trim();
  if (!/^\d{5}(-\d{4})?$/.test(zip) || zip.slice(0, 3) === "000") throw new MarketplaceError("Enter a valid US ZIP code.", 400);
  return zip.slice(0, 5);
}
/** ISO 3166-1 alpha-2 country code, normalized to uppercase. */
export function normalizeCountry(value: string) {
  const country = typeof value === "string" ? value.trim().toUpperCase() : "";
  if (!/^[A-Z]{2}$/.test(country)) throw new MarketplaceError("Enter a valid two-letter country code.", 400);
  return country;
}
/**
 * Canonical postal code for a quote/address comparison. US ZIPs keep the
 * existing 5-digit rule; other countries accept their own alphanumeric
 * formats, uppercased with single spaces (e.g. "M4B 1B3", "SW1A 1AA").
 */
export function normalizePostalCode(value: string, country: string) {
  if (country === "US") return usZip(value);
  const postal = typeof value === "string" ? value.trim().toUpperCase().replace(/\s+/g, " ") : "";
  if (postal.length < 3 || postal.length > 12 || !/^[A-Z0-9][A-Z0-9 -]*$/.test(postal))
    throw new MarketplaceError("Enter a valid postal code for the destination country.", 400);
  return postal;
}
function fingerprint(listing: ShippingListing) {
  return createHash("sha256").update(JSON.stringify([listing.id, listing.bucket_id, listing.price, listing.seller_zip, listing.package_weight_oz, listing.product_category, listing.sale_unit, listing.item_count, config, listing.shipping_parcel])).digest("hex");
}
export function estimateShipping(from: string, to: string, parcel: ShippingQuote["parcel"]) {
  const origin = usZip(from), destination = usZip(to);
  const [lat1, lon1] = config.zipRegions[Number(origin[0])];
  const [lat2, lon2] = config.zipRegions[Number(destination[0])];
  const rad = Math.PI / 180;
  const a = Math.sin((lat2-lat1)*rad/2)**2 + Math.cos(lat1*rad)*Math.cos(lat2*rad)*Math.sin((lon2-lon1)*rad/2)**2;
  const miles = origin.slice(0, 3) === destination.slice(0, 3) ? 0 : 3959 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  const zone = config.distanceBandsMiles.findIndex(limit => miles <= limit);
  const billableLb = Math.ceil(Math.max(parcel.weightOz/16, parcel.length*parcel.width*parcel.height/config.dimensionalDivisor));
  const row = config.estimates.find(rate => billableLb <= rate.maxLb);
  if (!row) throw new MarketplaceError("This package needs an owner-reviewed shipping quote.", 400);
  return { shippingCents: row.cents[zone], zone, billableLb };
}
export async function calculateShipping(listing: ShippingListing, buyerId: string, postalCode: string, country = "US", dependencies: { apiKey?: string; fetch?: typeof fetch; now?: number } = {}) {
  const destinationCountry = normalizeCountry(country);
  if (!listing.seller_zip) throw new MarketplaceError("The seller must add a ship-from ZIP to this listing before checkout.", 409);
  const from = usZip(listing.seller_zip), to = normalizePostalCode(postalCode, destinationCountry);
  const parcel = { ...(listing.shipping_parcel ?? (listing.bucket_id ? config.bucketParcels[listing.bucket_id] : undefined) ?? config.defaultParcel) };
  if (listing.package_weight_oz !== null && listing.package_weight_oz !== undefined) parcel.weightOz = Number(listing.package_weight_oz);
  if (!Number.isFinite(parcel.weightOz) || parcel.weightOz <= 0 || parcel.weightOz > 1120) throw new MarketplaceError("Package weight must be between 0 and 70 pounds.", 400);
  const apiKey = dependencies.apiKey ?? process.env.EASYPOST_API_KEY;
  let shippingCents: number, label: string, estimated = !apiKey, testRate = false;
  if (apiKey) {
    // Rate lookup only: this never buys a shipping label.
    let response: Response;
    try {
      response = await (dependencies.fetch ?? fetch)("https://api.easypost.com/beta/rates", {
        method: "POST", signal: AbortSignal.timeout(15_000),
        headers: { Authorization: `Basic ${Buffer.from(`${apiKey}:`).toString("base64")}`, "Content-Type": "application/json" },
        body: JSON.stringify({ shipment: { from_address: { zip: from, country: "US" }, to_address: { zip: to, country: destinationCountry },
          parcel: { weight: parcel.weightOz, length: parcel.length, width: parcel.width, height: parcel.height } } }),
      });
    } catch { throw new MarketplaceError("EasyPost could not be reached. No shipping charge was created. Try again shortly.", 503); }
    if (!response.ok) throw new MarketplaceError(`EasyPost rate lookup failed (HTTP ${response.status}). Ask the owner to check the shipping configuration.`, 503);
    const result = await response.json() as { rates?: { rate: string; currency: string; carrier: string; service: string; mode?: string }[] };
    const rates = (result.rates ?? []).filter(rate => rate.currency?.toUpperCase() === "USD" && Number.isFinite(Number(rate.rate)) && Number(rate.rate) > 0)
      .sort((a,b) => Number(a.rate)-Number(b.rate));
    if (!rates.length) throw new MarketplaceError("EasyPost returned no available shipping rates for this package.", 409);
    shippingCents = Math.round(Number(rates[0].rate)*100);
    testRate = rates[0].mode === "test";
    label = `${testRate ? "EasyPost test rate · " : ""}${rates[0].carrier} ${rates[0].service}`;
  } else if (destinationCountry !== "US") {
    // The built-in fallback estimator is US ZIP-distance based; international
    // destinations always need a live carrier rate.
    throw new MarketplaceError("International shipping needs a live carrier rate, which is unavailable right now. Try again shortly.", 503);
  } else {
    const estimate = estimateShipping(from, to, parcel);
    shippingCents = estimate.shippingCents;
    label = `Estimated shipping · weight/distance band ${estimate.zone + 1}`;
  }
  const quote: ShippingQuote = { listingId: listing.id, buyerId, fingerprint: fingerprint(listing), postalCode: to, country: destinationCountry,
    shippingCents, estimated, testRate, label, parcel, expiresAt: (dependencies.now ?? Date.now()) + config.quoteLifetimeMs };
  const payload = Buffer.from(JSON.stringify(quote)).toString("base64url");
  const signature = createHmac("sha256", signingKey).update(payload).digest("base64url");
  const itemCents = Math.round(Number(listing.price)*100);
  return { quoteToken: `${payload}.${signature}`, itemCents, shippingCents, grossCents: itemCents + shippingCents, estimated, testRate, label, expiresAt: new Date(quote.expiresAt).toISOString() };
}
/**
 * Signed shipping quote for a Printify-fulfilled listing. Printify is the
 * shipper, so there is no EasyPost rating and no seller parcel: the price is
 * the flat Printify US standard rate captured on the printify_products row
 * (first item + per-additional-item), the parcel is a nominal tee parcel
 * recorded for display only, and the destination is US-only in v1. The size
 * rides inside the signed payload (see ShippingQuote.variantSize).
 */
export function createPrintifyShippingQuote(
  listing: ShippingListing,
  buyerId: string,
  input: { postalCode: string; country?: string; size: string; quantity: number;
    firstCents: number; additionalCents: number; now?: number },
) {
  const country = normalizeCountry(input.country ?? "US");
  if (country !== "US") {
    throw new MarketplaceError("This item ships within the US only for now.", 409);
  }
  const to = normalizePostalCode(input.postalCode, "US");
  const quantity = input.quantity;
  if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 20) {
    throw new MarketplaceError("Choose a quantity between 1 and 20.", 400);
  }
  if (!input.size?.trim()) throw new MarketplaceError("Choose a size before calculating shipping.", 400);
  const shippingCents = input.firstCents + (quantity - 1) * input.additionalCents;
  if (!Number.isSafeInteger(shippingCents) || shippingCents < 0) {
    throw new MarketplaceError("Printify shipping is not configured for this listing yet.", 409);
  }
  const parcel = { ...config.defaultParcel };
  const quote: ShippingQuote = { listingId: listing.id, buyerId, fingerprint: fingerprint(listing), postalCode: to, country,
    shippingCents, estimated: false, testRate: false, label: "Printify standard shipping", parcel,
    variantSize: input.size, expiresAt: (input.now ?? Date.now()) + config.quoteLifetimeMs };
  const payload = Buffer.from(JSON.stringify(quote)).toString("base64url");
  const signature = createHmac("sha256", signingKey).update(payload).digest("base64url");
  // Same convention as calculateShipping: for a multi-unit selection the
  // listing passed in is checkoutSelection's synthetic bundle listing whose
  // price already totals every unit, so this is the full item total.
  const itemCents = Math.round(Number(listing.price) * 100);
  return { quoteToken: `${payload}.${signature}`, itemCents, shippingCents, grossCents: itemCents + shippingCents,
    estimated: false, testRate: false, label: quote.label, expiresAt: new Date(quote.expiresAt).toISOString() };
}

export function verifyShippingQuote(token: string, listing: ShippingListing, buyerId: string): ShippingQuote {
  try {
    const [payload, signature, extra] = token.split(".");
    if (extra || !payload || !signature || token.length > 5000) throw new Error();
    const expected = createHmac("sha256", signingKey).update(payload).digest();
    const received = Buffer.from(signature, "base64url");
    if (expected.length !== received.length || !timingSafeEqual(expected, received)) throw new Error();
    const quote = JSON.parse(Buffer.from(payload, "base64url").toString()) as ShippingQuote;
    if (quote.listingId !== listing.id || quote.buyerId !== buyerId || quote.fingerprint !== fingerprint(listing) ||
        quote.expiresAt < Date.now() || !Number.isSafeInteger(quote.shippingCents) || quote.shippingCents < 0) throw new Error();
    return quote;
  } catch { throw new MarketplaceError("Shipping quote expired or the listing changed. Calculate shipping again.", 409); }
}
export function validateDeliveryAddress(address: DeliveryAddress, quote: ShippingQuote) {
  for (const value of [address.name, address.line1, address.city, address.state]) {
    if (typeof value !== "string" || !value.trim() || value.length > 200) throw new MarketplaceError("Enter a complete delivery address.", 400);
  }
  const country = normalizeCountry(address.country);
  if (country !== quote.country)
    throw new MarketplaceError("Delivery country must match the shipping quote. Calculate shipping again for a different destination.", 400);
  if (normalizePostalCode(address.postalCode, country) !== quote.postalCode)
    throw new MarketplaceError("Delivery postal code must match the shipping quote. Calculate shipping again for a different destination.", 400);
  if (country === "US") {
    if (!/^[A-Za-z]{2}$/.test(address.state)) throw new MarketplaceError("Enter the two-letter US state code.", 400);
    return { name: address.name.trim(), address: { line1: address.line1.trim(), line2: address.line2?.trim() || undefined,
      city: address.city.trim(), state: address.state.toUpperCase(), postal_code: quote.postalCode, country: "US" } };
  }
  // Outside the US the state/province/region is free-form (not every country
  // uses two-letter subdivisions); keep the buyer's text, trimmed.
  return { name: address.name.trim(), address: { line1: address.line1.trim(), line2: address.line2?.trim() || undefined,
    city: address.city.trim(), state: address.state.trim(), postal_code: quote.postalCode, country } };
}

export function assertShippingPaymentMode(quote: Pick<ShippingQuote, "testRate">, stripeTestMode: boolean) {
  if (quote.testRate && !stripeTestMode)
    throw new MarketplaceError("EasyPost is in test mode. The owner must configure a production EasyPost key before live marketplace payments.", 503);
}

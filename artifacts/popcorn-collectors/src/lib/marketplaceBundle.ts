import type { Listing, MarketplaceBundleItem } from '@workspace/api-client-react';
import { centsLabel } from './marketplaceMoney';
import { BUNDLE_SAVINGS } from '@workspace/api-zod/marketplace-policy';

export const BUNDLE_MIN = 2;
export const BUNDLE_MAX = BUNDLE_SAVINGS.maximumItems;
export const BUNDLE_DISCOUNT_UNITS = BUNDLE_SAVINGS.minimumItems;
export const SELLER_BUNDLE_COPY = `Bundle savings: when a buyer checks out ${BUNDLE_DISCOUNT_UNITS} or more items (units) from you in one same-seller checkout, you save ${BUNDLE_SAVINGS.platformDiscountPercent}% on platform fees for that order. This includes ${BUNDLE_DISCOUNT_UNITS} or more of one listing, or a mix of listings. Each pin set or set of Medallions counts as one unit. Listings not eligible for bundling are always bought alone, one unit at a time. Processing fees are not discounted, and buyer prices do not change.`;

/** Listings a shopper may add to a bundle: someone else's approved, available sale listing. */
export const stockOf = (l: Listing) => Math.max(0, Math.trunc(l.quantityAvailable ?? 1));
/** Seller opted in (default true when the field is absent). */
export const sellerAllowsBundling = (l: Listing) => l.bundleEligible !== false;
export const MAX_CHECKOUT_UNITS = 20;

/** Purchasable by this shopper at all: someone else's approved, listed, in-stock sale listing. */
export function purchasable(l: Listing, meId?: string) {
  return l.memberId !== meId && (l.type === 'sale' || l.type === 'both') && (l.status ?? 'listed') === 'listed' && l.reviewStatus === 'approved' && stockOf(l) > 0;
}
export function bundleEligible(l: Listing, meId?: string) {
  return sellerAllowsBundling(l) && purchasable(l, meId) && l.memberId !== meId && (l.type === 'sale' || l.type === 'both') && (l.status ?? 'listed') === 'listed' && l.reviewStatus === 'approved';
}

export type SellerGroup = { sellerId: string; sellerName: string; listings: Listing[] };
export function groupBySeller(listings: Listing[], meId?: string): SellerGroup[] {
  const map = new Map<string, SellerGroup>();
  for (const l of listings) {
    if (!bundleEligible(l, meId)) continue;
    const g = map.get(l.memberId) ?? { sellerId: l.memberId, sellerName: l.memberName, listings: [] };
    g.listings.push(l); map.set(l.memberId, g);
  }
  return [...map.values()].filter(g => g.listings.length >= BUNDLE_MIN).sort((a, b) => a.sellerName.localeCompare(b.sellerName));
}

/** Toggle a listing; selecting from a different seller starts a new bundle. Caps at BUNDLE_MAX. */
export function toggleBundle(selected: Listing[], l: Listing): Listing[] {
  if (selected.some(s => s.id === l.id)) return selected.filter(s => s.id !== l.id);
  const same = selected.filter(s => s.memberId === l.memberId);
  if (same.length >= BUNDLE_MAX) return same;
  return [...same, l];
}

/** All selected ids, sorted, distinct, numeric. */
export function bundleIds(listings: Listing[]): number[] {
  return [...new Set(listings.map(l => Number(l.id)))].sort((a, b) => a - b);
}
/** Route id must equal the lowest sorted id. */
export const bundleRouteId = (listings: Listing[]) => bundleIds(listings)[0];
export const validBundle = (listings: Listing[]) => {
  const ids = bundleIds(listings);
  return ids.length >= BUNDLE_MIN && ids.length <= BUNDLE_MAX && new Set(listings.map(l => l.memberId)).size === 1;
};
export const listingTitle = (l: Listing) => l.itemTitle?.trim() || l.bucketName;

/** Other same-seller listings a buyer may add next to the primary item. Empty when the primary opted out. */
export function crossSellCandidates(all: Listing[], primary: Listing, meId?: string): Listing[] {
  if (!sellerAllowsBundling(primary)) return [];
  return all.filter(l => l.id !== primary.id && l.memberId === primary.memberId && bundleEligible(l, meId));
}

export type CheckoutLine = { listing: Listing; quantity: number };
/** Largest quantity allowed for a line given stock, opt-out and the remaining unit budget. */
export function maxQuantity(line: CheckoutLine, lines: CheckoutLine[]) {
  if (!sellerAllowsBundling(line.listing)) return 1;
  const others = lines.filter(x => x.listing.id !== line.listing.id).reduce((n, x) => n + x.quantity, 0);
  return Math.max(1, Math.min(stockOf(line.listing), MAX_CHECKOUT_UNITS - others));
}
export const clampQuantity = (value: number, max: number) => Math.max(1, Math.min(max, Math.trunc(Number.isFinite(value) ? value : 1)));
export const totalUnits = (lines: CheckoutLine[]) => lines.reduce((n, x) => n + x.quantity, 0);

/** Client-side guard mirroring server rules; returns '' when valid. */
export function validateCheckoutLines(lines: CheckoutLine[]): string {
  if (!lines.length) return 'Choose at least one item.';
  if (new Set(lines.map(l => l.listing.memberId)).size !== 1) return 'Combined checkout works with one seller at a time.';
  if (totalUnits(lines) > MAX_CHECKOUT_UNITS) return `Checkout is limited to ${MAX_CHECKOUT_UNITS} units.`;
  for (const l of lines) {
    if (!Number.isInteger(l.quantity) || l.quantity < 1) return 'Quantities must be whole numbers of 1 or more.';
    if (l.quantity > stockOf(l.listing)) return `Only ${stockOf(l.listing)} available for ${listingTitle(l.listing)}.`;
    if (!sellerAllowsBundling(l.listing) && (lines.length > 1 || l.quantity > 1)) return `${listingTitle(l.listing)} is not eligible for bundling and must be bought alone, one at a time.`;
  }
  return '';
}

/** Route id + request extras for quote and checkout. listingIds only when >1 listing; quantities only when any unit count exceeds 1. */
export function checkoutRequest(lines: CheckoutLine[]) {
  const ids = bundleIds(lines.map(l => l.listing));
  const extra: { listingIds?: number[]; quantities?: Record<string, number> } = {};
  if (ids.length > 1) extra.listingIds = ids;
  if (lines.some(l => l.quantity > 1)) extra.quantities = Object.fromEntries(lines.map(l => [String(Number(l.listing.id)), l.quantity]));
  return { routeId: String(ids[0]), extra };
}

/** Order line: amountCents is the UNIT price; quantity is the unit count. */
export function orderItemLine(item: MarketplaceBundleItem) {
  const qty = Math.max(1, item.quantity ?? 1);
  return qty > 1 ? `${item.title} · ${centsLabel(item.amountCents)} each x ${qty} = ${centsLabel(item.amountCents * qty)}` : `${item.title} · ${centsLabel(item.amountCents)}`;
}

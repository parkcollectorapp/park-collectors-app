import type { MarketplaceOffer } from '@workspace/api-client-react';

/**
 * Marketplace offers helpers — line-for-line ports of the pure logic in the
 * web app's components/MarketplaceOffers.tsx, so the native offers flow
 * parses amounts, labels statuses, and gates responses identically to the
 * website. Dependency-free: no React Native imports, only the shared
 * MarketplaceOffer type.
 */

export const MAX_CENTS = 99_999_999;

export const centsLabel = (cents: number): string =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);

/**
 * Server error text from a generated-client failure: the web reads
 * apiFailure(e).data?.error, and the shared client's ApiError carries the
 * parsed response body on `.data`, so the same read works natively.
 */
export function errText(error: unknown, fallback: string): string {
  if (error && typeof error === 'object') {
    const data = (error as { data?: unknown }).data;
    if (data && typeof data === 'object') {
      const message = (data as { error?: unknown }).error;
      if (typeof message === 'string') return message;
    }
  }
  return fallback;
}

/** Strict dollars-and-cents parse: digits with optional . and 1-2 decimals. Returns cents or an error. */
export function parseOfferCents(raw: string): { cents: number } | { error: string } {
  const v = raw.trim().replace(/^\$/, '');
  if (!v) return { error: 'Enter an offer amount.' };
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return { error: 'Use a dollar amount like 42 or 42.50 (no more than two decimals).' };
  const [whole, frac = ''] = v.split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents < 1) return { error: 'Offer must be at least $0.01.' };
  if (cents > MAX_CENTS) return { error: `Offer cannot exceed ${centsLabel(MAX_CENTS)}.` };
  return { cents };
}

export const OPEN_STATUSES = ['pending', 'countered'];
export const isOpen = (o: MarketplaceOffer): boolean => OPEN_STATUSES.includes(o.status);
export const canRespond = (o: MarketplaceOffer, meId?: string): boolean =>
  Boolean(meId) && meId !== o.proposerId && isOpen(o) && o.available && (meId === o.buyerId || meId === o.sellerId);
export const awaitingMe = (offers: MarketplaceOffer[], meId?: string): MarketplaceOffer[] =>
  offers.filter((o) => canRespond(o, meId));

export const offerStatusLabel: Record<string, string> = {
  pending: 'Pending',
  countered: 'Countered',
  accepted: 'Accepted',
  declined: 'Declined',
  expired: 'Expired',
  canceled: 'Canceled',
  withdrawn: 'Withdrawn',
};

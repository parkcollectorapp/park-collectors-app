import { describe, expect, it } from 'vitest';
import type { MarketplaceOffer } from '@workspace/api-client-react';
import { awaitingMe, canRespond, parseOfferCents } from './MarketplaceOffers';

const offer = (p: Partial<MarketplaceOffer> = {}): MarketplaceOffer => ({ id: 1, listingId: 2, buyerId: 'b', sellerId: 's', buyerName: 'B', sellerName: 'S', title: 'T', amountCents: 4250, status: 'pending', proposerId: 'b', version: 1, available: true, bundleListingIds: [], bundleTitles: [], ...p });

describe('parseOfferCents', () => {
  it('accepts strict dollar amounts', () => {
    expect(parseOfferCents('42')).toEqual({ cents: 4200 });
    expect(parseOfferCents('$42.5')).toEqual({ cents: 4250 });
    expect(parseOfferCents('0.01')).toEqual({ cents: 1 });
  });
  it('rejects invalid input', () => {
    for (const v of ['', '1.234', '-3', 'abc', '1e3', '0', '0.00', '1,000', '1000000']) expect('error' in parseOfferCents(v)).toBe(true);
  });
});

describe('canRespond', () => {
  it('only the non-proposer party may respond to an open available offer', () => {
    expect(canRespond(offer(), 's')).toBe(true);
    expect(canRespond(offer(), 'b')).toBe(false);
    expect(canRespond(offer(), 'x')).toBe(false);
    expect(canRespond(offer({ status: 'countered', proposerId: 's' }), 'b')).toBe(true);
    expect(canRespond(offer({ available: false }), 's')).toBe(false);
    expect(canRespond(offer({ status: 'accepted' }), 's')).toBe(false);
    expect(awaitingMe([offer(), offer({ id: 2, status: 'declined' })], 's')).toHaveLength(1);
  });
});

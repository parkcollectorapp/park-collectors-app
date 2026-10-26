import { describe, expect, it } from 'vitest';
import { availableActions, quote, validateListingMoney } from '@/lib/marketplaceMoney';
import { FEE_COPY } from './Marketplace';

describe('marketplace money', () => {
  it('computes 5% of item+shipping with integer cent rounding', () => {
    expect(quote(19.99, 5.01)).toEqual({ itemCents: 1999, shippingCents: 501, grossCents: 2500, feeCents: 125, netCents: 2375 });
    expect(quote(10.1, 0).feeCents).toBe(51);
  });
  it('validates sale listings and leaves trades alone', () => {
    expect(validateListingMoney('trade', 0, undefined)).toBe('');
    expect(validateListingMoney('sale', 0, 0)).toMatch(/at least/);
    expect(validateListingMoney('both', 5, undefined)).toMatch(/shipping/);
    expect(validateListingMoney('sale', 999999.99, 0.01)).toMatch(/999,999.99/);
    expect(validateListingMoney('sale', 5, 0)).toBe('');
  });
  it('uses exact fee copy', () => { expect(FEE_COPY).toBe('A 5% seller fee is deducted from your payout.'); });
  it('gates actions by role and state', () => {
    const buyer = { isBuyer: true, isSeller: false, isOwner: false };
    const seller = { isBuyer: false, isSeller: true, isOwner: false };
    const owner = { isBuyer: false, isSeller: false, isOwner: true };
    expect(availableActions('paid', seller)).toEqual(['ship']);
    expect(availableActions('paid', buyer)).toEqual([]);
    expect(availableActions('shipped', buyer)).toEqual(['receive']);
    expect(availableActions('shipped', owner)).toEqual(['confirm_delivery', 'refund']);
    expect(availableActions('delivered', owner)).toEqual(['release', 'refund']);
    expect(availableActions('released', owner)).toEqual([]);
    expect(availableActions('reserved', seller)).toEqual(['cancel']);
    expect(availableActions('listed', buyer)).toEqual(['verify', 'cancel']);
  });
});

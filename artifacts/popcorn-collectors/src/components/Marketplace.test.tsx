import { describe, expect, it } from 'vitest';
import { availableActions, quote, validateListingMoney } from '@/lib/marketplaceMoney';
import { FEE_COPY } from './Marketplace';

describe('marketplace money', () => {
  it('computes flat per-bucket and transaction processing with integer cent rounding', () => {
    expect(quote(19.99, 5.01)).toEqual({ itemCents: 1999, shippingCents: 501, grossCents: 2500, platformFeeCents: 500, processingFeeCents: 105, feeCents: 605, netCents: 1895 });
    expect(quote(10.1, 0).feeCents).toBe(560);
  });
  it('validates sale listings and leaves trades alone', () => {
    expect(validateListingMoney('trade', 0, undefined)).toBe('');
    expect(validateListingMoney('sale', 0, 0)).toMatch(/at least/);
    expect(validateListingMoney('both', 5, undefined)).toMatch(/shipping/);
    expect(validateListingMoney('sale', 999999.99, 0.01)).toMatch(/999,999.99/);
    expect(validateListingMoney('sale', 5, 0)).toMatch(/cover/);
    expect(validateListingMoney('sale', 6, 0)).toBe('');
  });
  it('uses the category fee copy', () => { expect(FEE_COPY).toContain('$1.00 per single Pin or Medallion'); expect(FEE_COPY).toContain('set of 4 Medallions'); expect(FEE_COPY).toContain('2.99% + $0.30'); expect(FEE_COPY).not.toContain('5%'); });
  it('previews lower single-item fees and flat set fees', () => {
    expect(quote(20, 5, { productCategory: 'pin' })).toMatchObject({ platformFeeCents: 100, processingFeeCents: 105, netCents: 2295 });
    expect(quote(20, 5, { productCategory: 'pin', saleUnit: 'set', itemCount: 3 })).toMatchObject({ platformFeeCents: 500, netCents: 1895 });
    expect(quote(20, 5, { productCategory: 'medallion', saleUnit: 'set', itemCount: 4 })).toMatchObject({ platformFeeCents: 500, netCents: 1895 });
    expect(validateListingMoney('sale', 2, 0, { productCategory: 'pin' })).toBe('');
    expect(validateListingMoney('sale', 2, 0, { productCategory: 'bucket' })).toMatch(/cover/);
  });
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

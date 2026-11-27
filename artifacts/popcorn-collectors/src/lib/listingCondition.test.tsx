import { describe, expect, it } from 'vitest';
import { listingConditionOptions, splitListingCondition, storeListingCondition } from './listingCondition';

describe('listing condition choices', () => {
  it('offers the requested condition levels', () => {
    expect(listingConditionOptions).toEqual([
      'New w tags',
      'New without tags',
      'Great — small scratches',
      'Good — modestly used',
      'Okay — used a lot',
    ]);
  });

  it('stores and restores lanyard choice for popcorn bucket listings', () => {
    const withLanyard = storeListingCondition('New w tags', 'bucket', true);
    const withoutLanyard = storeListingCondition('Good — modestly used', 'bucket', false);

    expect(splitListingCondition(withLanyard)).toEqual({ condition: 'New w tags', lanyardIncluded: true });
    expect(splitListingCondition(withoutLanyard)).toEqual({ condition: 'Good — modestly used', lanyardIncluded: false });
  });

  it('preserves older free-text conditions and does not add lanyard details to other categories', () => {
    expect(splitListingCondition('Small scratch on side')).toEqual({ condition: 'Small scratch on side', lanyardIncluded: false });
    expect(storeListingCondition('New w tags', 'pin', true)).toBe('New w tags');
  });
});

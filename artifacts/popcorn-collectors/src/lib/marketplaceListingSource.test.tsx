import { describe, expect, it } from 'vitest';
import { marketplaceListingSource } from './marketplaceListingSource';

describe('marketplace listing source', () => {
  it('uses public listings for shared bundles, including signed-in recipients', () => {
    expect(marketplaceListingSource(false, true)).toBe('public');
    expect(marketplaceListingSource(true, true)).toBe('public');
  });

  it('keeps the normal signed-in marketplace on the member listing source', () => {
    expect(marketplaceListingSource(true, false)).toBe('member');
    expect(marketplaceListingSource(false, false)).toBe('public');
  });
});

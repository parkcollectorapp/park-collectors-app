import { describe, expect, it } from 'vitest';
import type { Listing } from '@workspace/api-client-react';
import { filterByCategory, isReseller, listingToInput, normaliseListingInput, validateCategory, blankListingInput, productCategories, categoryLabels } from './listingCategories';

const base = { id: 'L1', bucketId: 'item-L1', bucketName: 'Haunted Mansion pin', memberId: 'm', memberName: 'Ana', type: 'sale', price: 12, condition: 'New', notes: '', createdAt: '2024-01-01', photoIds: ['p1'], photoSource: 'upload' } as unknown as Listing;
const pin = { ...base, productCategory: 'pin', itemTitle: 'Haunted Mansion pin' } as unknown as Listing;
const bucket = { ...base, id: 'L2', bucketId: '293', bucketName: 'Figment', photoSource: 'catalog', photoIds: [] } as unknown as Listing;

describe('listing categories', () => {
  it('uses the owner’s exact category labels including Sippers', () => {
    expect(productCategories.map(category => categoryLabels[category])).toEqual([
      'Popcorn Bucket', 'Sippers', 'Pins', 'Loungefly', 'Medallions', 'Ears',
    ]);
  });
  it('only treats Disney Shopper as reseller', () => {
    expect(isReseller({ memberType: 'Disney Shopper' })).toBe(true);
    expect(isReseller({ memberType: 'Collector' })).toBe(false);
  });
  it('duplicates without carrying listing IDs or synthetic bucketId', () => {
    const input = listingToInput(pin) as unknown as Record<string, unknown>;
    expect(input.id).toBeUndefined();
    expect(input.bucketId).toBe('');
    expect(input.itemTitle).toBe('Haunted Mansion pin');
    expect(listingToInput(bucket).productCategory).toBe('bucket');
  });
  it('requires seller-uploaded photos for every category', () => {
    expect(validateCategory({ ...blankListingInput(), productCategory: 'ears', itemTitle: ' ' })).toMatch(/title/);
    expect(validateCategory({ ...blankListingInput(), productCategory: 'ears', itemTitle: 'Ears' })).toMatch(/photo/);
    expect(validateCategory({ ...blankListingInput(), productCategory: 'ears', itemTitle: 'Ears', photoIds: ['x'] })).toBe('');
    expect(validateCategory({ ...blankListingInput('293') })).toMatch(/photo/);
    expect(validateCategory({ ...blankListingInput('293'), photoIds: ['x'] })).toBe('');
    expect(normaliseListingInput({ ...blankListingInput('9'), productCategory: 'pin', itemTitle: ' A ' })).toMatchObject({ bucketId: '', itemTitle: 'A', photoSource: 'upload' });
    expect(blankListingInput('9').photoSource).toBe('upload');
  });
  it('filters by category', () => {
    expect(filterByCategory([pin, bucket], 'pin')).toEqual([pin]);
    expect(filterByCategory([pin, bucket], '')).toHaveLength(2);
  });
});

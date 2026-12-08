import { describe, expect, it } from 'vitest';
import type { Listing } from '@workspace/api-client-react';
import { filterByCategory, isReseller, listingToInput, listingDisplayTitle, marketplaceGroupKey, normaliseListingInput, validateCategory, blankListingInput, productCategories, categoryLabels } from './listingCategories';

const base = { id: 'L1', bucketId: 'item-L1', bucketName: 'Haunted Mansion pin', memberId: 'm', memberName: 'Ana', type: 'sale', price: 12, condition: 'New', notes: '', createdAt: '2024-01-01', photoIds: ['p1'], photoSource: 'upload' } as unknown as Listing;
const pin = { ...base, productCategory: 'pin', itemTitle: 'Haunted Mansion pin' } as unknown as Listing;
const bucket = { ...base, id: 'L2', bucketId: '293', bucketName: 'Figment', photoSource: 'catalog', photoIds: [] } as unknown as Listing;

describe('listing categories', () => {
  it('uses the owner’s exact category labels including Sippers', () => {
    expect(productCategories.map(category => categoryLabels[category])).toEqual([
      'Popcorn Bucket', 'Sippers', 'Pins', 'Loungefly', 'Medallions', 'Ears', 'Ice Cream Buckets',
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
  it('preserves optional custom display titles without changing catalog identity', () => {
    const catalogPin = { ...pin, referenceItemId: 'pin-catalog-id', listingTitle: '  Mystery box edition  ' } as Listing;
    const editInput = listingToInput(catalogPin, 'edit');
    expect(editInput.listingTitle).toBe('  Mystery box edition  ');
    expect(normaliseListingInput(editInput).listingTitle).toBe('Mystery box edition');
    expect(listingDisplayTitle(catalogPin)).toBe('Mystery box edition');

    const catalogBucket = { ...base, bucketId: 'bucket-293', bucketName: 'Mickey Train', listingTitle: 'Light-up special edition' } as Listing;
    expect(marketplaceGroupKey(catalogBucket)).toBe('bucket-293');
    expect(listingDisplayTitle(catalogBucket)).toBe('Light-up special edition');
    expect(listingDisplayTitle({ ...catalogBucket, listingTitle: null })).toBe('Mickey Train');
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
  it('supports manual bucket listings without creating catalog IDs', () => {
    const form = { ...blankListingInput(), productCategory: 'bucket' as const, bucketId: '', itemTitle: 'Dollywood Train Bucket', photoIds: ['photo'] };
    expect(validateCategory(form)).toBe('');
    expect(normaliseListingInput(form)).toMatchObject({ bucketId: '', itemTitle: 'Dollywood Train Bucket', referenceItemId: null });
    const uncataloged = { ...base, id: 'M4', productCategory: 'bucket', bucketId: 'item-M4', itemTitle: 'Dollywood Train Bucket', bucketName: 'Dollywood Train Bucket' } as unknown as Listing;
    expect(listingToInput(uncataloged, 'edit')).toMatchObject({ bucketId: '', itemTitle: 'Dollywood Train Bucket' });
    expect(marketplaceGroupKey(uncataloged)).toBe('bucket:dollywood train bucket');
  });
  it('filters by category', () => {
    expect(filterByCategory([pin, bucket], 'pin')).toEqual([pin]);
    expect(filterByCategory([pin, bucket], '')).toHaveLength(2);
  });
});

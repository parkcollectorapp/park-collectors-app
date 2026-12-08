import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { CatalogMarketplaceEntry } from './BucketMarketplaceEntry';
import { referenceCatalogItems } from '@/lib/referenceCatalog';
import { referenceSaleInput, referenceSalePath } from '@/lib/catalogSale';

afterEach(cleanup);

describe('catalog marketplace entry for every reference category', () => {
  it.each([
    ['sippers', 'sipper'], ['pins', 'pin'], ['loungefly', 'loungefly'],
    ['ears', 'ears'], ['medallions', 'medallion'], ['ice-cream-buckets', 'ice-cream-bucket'],
  ])('prefills %s listings with the verified item title and category', (category, saleCategory) => {
    const item = referenceCatalogItems.find(entry => entry.category === category)!;
    expect(item).toBeTruthy();
    const path = referenceSalePath(item.id);
    render(<CatalogMarketplaceEntry path={path} />);
    expect(screen.getByText('Do you have one of these for sale?')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'List in our Marketplace' }).getAttribute('href')).toBe(path);
    expect(referenceSaleInput(new URLSearchParams(path.split('?')[1]).get('referenceItemId')!))
      .toMatchObject({ productCategory: saleCategory, itemTitle: item.name, bucketId: '', photoSource: 'upload', type: 'sale' });
  });
  it('does not build a listing for a nonexistent reference entry', () => {
    expect(referenceSaleInput('not-a-real-catalog-id')).toBeNull();
  });
});

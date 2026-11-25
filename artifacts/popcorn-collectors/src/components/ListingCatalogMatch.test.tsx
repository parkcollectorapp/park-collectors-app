import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

const apiMocks = vi.hoisted(() => ({ additions: [] as unknown[] }));
vi.mock('@workspace/api-client-react', () => ({
  useGetReferenceCatalogAdditions: () => ({ data: apiMocks.additions, isLoading: false }),
}));

import { ListingCatalogMatch } from './ListingCatalogMatch';
import { referenceCatalogItems } from '@/lib/referenceCatalog';
import { referenceSaleInput } from '@/lib/catalogSale';
import { listingToInput, normaliseListingInput } from '@/lib/listingCategories';
import type { Listing } from '@workspace/api-client-react';

afterEach(() => { cleanup(); apiMocks.additions = []; });
it('preserves the exact item identity from a catalog sale link through create, edit and duplicate', () => {
  const item = referenceCatalogItems.find(i => i.category === 'pins')!;
  const form = referenceSaleInput(item.id)!;
  expect(form.referenceItemId).toBe(item.id);
  expect(normaliseListingInput(form).referenceItemId).toBe(item.id);
  const listing = { ...form, id: '999', bucketName: item.name } as Listing;
  expect(listingToInput(listing, 'edit').referenceItemId).toBe(item.id);
  expect(listingToInput(listing, 'duplicate').referenceItemId).toBe(item.id);
});

it('lets a seller select the matching item and pre-fills its title', () => {
  const pins = referenceCatalogItems.filter(i => i.category === 'pins');
  const form = referenceSaleInput(pins[0]!.id)!;
  const onChange = vi.fn();
  render(<ListingCatalogMatch form={form} onChange={onChange} />);
  const select = screen.getByTestId('select-listing-catalog-match');
  expect((select as HTMLSelectElement).value).toBe(form.referenceItemId);
  fireEvent.change(select, { target: { value: pins[1]!.id } });
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ referenceItemId: pins[1]!.id, itemTitle: pins[1]!.name }));
  expect(screen.queryByRole('option', { name: /Stitch Christmas Tree Sipper/ })).toBeNull();
  fireEvent.change(select, { target: { value: '' } });
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ referenceItemId: null, itemTitle: '' }));
});

it('filters owner-approved catalog additions by Other parks', () => {
  apiMocks.additions = [{
    id: 'test-cedarpoint-pin', category: 'pins', name: 'Cedar Point Festival Pin', year: 2026,
    resorts: ['Cedar Point'], location: 'Cedar Point', releaseDate: null,
    reportedOn: '2026-11-25', releaseStatus: 'available', price: null, notes: '',
    imageUrl: '', imageCredit: '', sourceUrl: '', sourceTitle: '',
  }];
  const pin = referenceCatalogItems.find(i => i.category === 'pins')!;
  render(<ListingCatalogMatch form={referenceSaleInput(pin.id)!} onChange={vi.fn()} parkBrand="other" />);
  expect(screen.getByRole('option', { name: 'Cedar Point Festival Pin (2026)' })).toBeTruthy();
  expect(screen.queryByRole('option', { name: /Universal Studios/ })).toBeNull();
});

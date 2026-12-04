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
  const picker = screen.getByTestId('select-listing-catalog-match');
  expect(picker.textContent).toContain(pins[0]!.name);
  fireEvent.click(picker);
  const withPhoto = pins.find(pin => pin.imageUrl);
  expect(withPhoto).toBeTruthy();
  expect(screen.getAllByTestId(`img-catalog-option-${withPhoto!.id}`).some(image => image.getAttribute('src') === withPhoto!.imageUrl)).toBe(true);
  fireEvent.click(screen.getByTestId(`select-listing-catalog-match-option-${pins[1]!.id}`));
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ referenceItemId: pins[1]!.id, itemTitle: pins[1]!.name, listingTitle: null }));
  expect(screen.queryByText(/Stitch Christmas Tree Sipper/)).toBeNull();
  fireEvent.click(picker);
  fireEvent.click(screen.getByTestId('select-listing-catalog-match-clear'));
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ referenceItemId: null, itemTitle: '', listingTitle: null }));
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
  fireEvent.click(screen.getByTestId('select-listing-catalog-match'));
  expect(screen.getByTestId('select-listing-catalog-match-option-test-cedarpoint-pin')).toBeTruthy();
  expect(screen.queryByText(/Universal Studios/)).toBeNull();
});

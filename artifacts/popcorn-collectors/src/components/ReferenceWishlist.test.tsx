import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mocks = vi.hoisted(() => ({
  wishlist: [] as { itemId: string; category: string; wishlisted: boolean }[],
  owned: [] as { itemId: string; category: string; owned: boolean }[],
  wishMutate: vi.fn(), ownMutate: vi.fn(), reportMutate: vi.fn(),
}));
vi.mock('@workspace/api-client-react', () => ({
  useGetReferenceCatalogAdditions: () => ({ data: [], isLoading: false, isError: false }),
  useGetMyShelf: () => ({data:{wishlist:[]},isLoading:false,isError:false}),
  useGetMyReferenceWishlist: () => ({ data: mocks.wishlist, isLoading: false, isError: false }),
  useSetReferenceWishlistItem: () => ({ mutate: mocks.wishMutate }),
  getGetMyReferenceWishlistQueryKey: () => ['/wish'],
  useGetMyReferenceCollection: () => ({ data: mocks.owned, isLoading: false, isError: false }),
  useSetReferenceCollectionItem: () => ({ mutate: mocks.ownMutate }),
  useSubmitReferenceReleaseReport: () => ({ mutate: mocks.reportMutate, isPending: false }),
  getGetMyReferenceCollectionQueryKey: () => ['/owned'],
  getGetMemberReferenceCollectionQueryKey: () => ['/member-owned'],
}));
import { ReferenceItemDetail } from './ReferenceItemDetail';
import { PinWishlist, PinWishlistPage, ReferenceWishlistPage } from './ReferenceWishlist';
import { ReferenceCard } from './CatalogChooser';
import { referenceItemsFor } from '@/lib/referenceCatalog';
import { referenceSaleInput, referenceSalePath } from '@/lib/catalogSale';

const pin = referenceItemsFor('pins')[0];
const loungeflyParkReleases2026 = referenceItemsFor('loungefly').filter(item => /^2026-loungefly-[a-z]/.test(item.id));
const earsParkReleases2026 = referenceItemsFor('ears').filter(item => /^2026-ears-[a-z]/.test(item.id));
const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
afterEach(() => { cleanup(); mocks.wishlist = []; mocks.owned = []; vi.clearAllMocks(); });

it.each([...loungeflyParkReleases2026, ...earsParkReleases2026].map(item => [item.name, item] as const))('%s has its own page, photo, collection, wish list and marketplace actions', (_name, item) => {
  wrap(<ReferenceItemDetail category={item.category} itemId={item.id} />);
  expect(screen.getByTestId('text-reference-name').textContent).toBe(item.name);
  expect(document.querySelector(`img[src="${item.imageUrl}"]`)).toBeTruthy();
  fireEvent.click(screen.getByTestId('button-toggle-reference'));
  expect(mocks.ownMutate.mock.calls[0][0]).toEqual({ itemId: item.id, data: { owned: true } });
  fireEvent.click(screen.getByTestId('button-toggle-reference-wishlist'));
  expect(mocks.wishMutate.mock.calls[0][0]).toEqual({ itemId: item.id, data: { wishlisted: true } });
  expect(document.querySelector(`a[href="${referenceSalePath(item.id)}"]`)).toBeTruthy();
  expect(referenceSaleInput(item.id)).toMatchObject({ productCategory: item.category, itemTitle: item.name });
});

it('researched ear additions preserve unique identities and do not duplicate existing photos or names', () => {
  expect(earsParkReleases2026).toHaveLength(20);
  const ears = referenceItemsFor('ears');
  const original = ears.filter(item => !earsParkReleases2026.includes(item));
  expect(original).toHaveLength(87);
  expect(new Set(ears.map(item => item.id)).size).toBe(ears.length);
  for (const item of earsParkReleases2026) {
    expect(original.some(old => old.name.toLowerCase() === item.name.toLowerCase() || old.imageUrl === item.imageUrl)).toBe(false);
    expect(item.year).toBe(2026);
    expect(item.sourceUrl).toMatch(/^https:\/\/mickeyblog\.com\/2026\//);
    expect(item.imageUrl).toMatch(/^https:\/\/mickeyblog\.com\/wp-content\/uploads\/2026\//);
  }
});

it.each(earsParkReleases2026.map(item => [item.name, item] as const))('%s catalog card opens its own page', (_name, item) => {
  wrap(<ReferenceCard item={item} index={0} />);
  expect(screen.getByTestId(`link-reference-${item.id}`).getAttribute('href')).toBe(`/catalog/ears/${item.id}`);
});

it('pin page offers independent Pin Board and wish list actions', () => {
  wrap(<ReferenceItemDetail category="pins" itemId={pin.id} />);
  expect(screen.getByTestId('text-reference-name').textContent).toBe(pin.name);
  expect(screen.getByTestId('button-toggle-reference').textContent).toContain('Add to my Pin Board');
  fireEvent.click(screen.getByTestId('button-toggle-reference-wishlist'));
  expect(mocks.wishMutate.mock.calls[0][0]).toEqual({ itemId: pin.id, data: { wishlisted: true } });
  expect(mocks.ownMutate).not.toHaveBeenCalled();
});

it('lets a collector report a release issue from its detail page', () => {
  wrap(<ReferenceItemDetail category="pins" itemId={pin.id} />);
  fireEvent.click(screen.getByTestId('button-report-reference-release'));
  fireEvent.change(screen.getByLabelText('What looks wrong?'), { target: { value: 'source' } });
  fireEvent.change(screen.getByTestId('input-report-reference-details'), { target: { value: 'The source does not show this release date.' } });
  fireEvent.click(screen.getByTestId('button-submit-reference-report'));
  expect(mocks.reportMutate.mock.calls[0][0]).toEqual({
    data: { category: 'pins', itemId: pin.id, issueType: 'source', details: 'The source does not show this release date.' },
  });
});
it('saved pin page can remove wishlist without removing ownership', () => {
  mocks.wishlist = [{ itemId: pin.id, category: 'pins', wishlisted: true }];
  mocks.owned = [{ itemId: pin.id, category: 'pins', owned: true }];
  wrap(<ReferenceItemDetail category="pins" itemId={pin.id} />);
  expect(screen.getByTestId('button-toggle-reference').textContent).toContain('In my Pin Board');
  expect(screen.getByTestId('button-toggle-reference-wishlist').textContent).toContain('On my wish list');
  fireEvent.click(screen.getByTestId('button-toggle-reference-wishlist'));
  expect(mocks.wishMutate.mock.calls[0][0]).toEqual({ itemId: pin.id, data: { wishlisted: false } });
  expect(mocks.ownMutate).not.toHaveBeenCalled();
});
it('wish list displays saved pins linking back to their detail pages', () => {
  mocks.wishlist = [{ itemId: pin.id, category: 'pins', wishlisted: true }];
  wrap(<PinWishlist />);
  expect(screen.getByTestId(`link-collection-item-${pin.id}`).getAttribute('href')).toBe(`/catalog/pins/${pin.id}`);
  fireEvent.click(screen.getByRole('button', { name: /Remove from my wish list/ }));
  expect(mocks.wishMutate.mock.calls[0][0]).toEqual({ itemId: pin.id, data: { wishlisted: false } });
});
it('pin wish list page has a visible active Pins tab independent of bucket wish lists', () => {
  wrap(<PinWishlistPage />);
  expect(screen.getByRole('link', { name: 'Pins, 0 items' }).getAttribute('href')).toBe('/wishlist/pins');
  expect(screen.getByRole('link', { name: 'Pins, 0 items' }).getAttribute('aria-current')).toBe('page');
  expect(screen.getByRole('link', { name: 'Buckets, 0 items' }).getAttribute('href')).toBe('/wishlist');
  expect(screen.getByRole('heading', { name: 'My pin wish list' })).toBeTruthy();
});

it.each(['pins', 'sippers', 'loungefly', 'ears', 'medallions', 'ice-cream-buckets'])('%s catalog card has working collection/wishlist buttons and a detail link', category => {
  const item = referenceItemsFor(category)[0];
  wrap(<ReferenceCard item={item} index={0} />);
  expect(screen.getByTestId(`link-reference-${item.id}`).getAttribute('href')).toBe(`/catalog/${category}/${item.id}`);
  fireEvent.click(screen.getByRole('button', { name: 'Add to my collection' }));
  expect(mocks.ownMutate.mock.calls[0][0]).toEqual({ itemId: item.id, data: { owned: true } });
  fireEvent.click(screen.getByRole('button', { name: 'Add to my wish list' }));
  expect(mocks.wishMutate.mock.calls[0][0]).toEqual({ itemId: item.id, data: { wishlisted: true } });
});

it.each(['pins', 'sippers', 'loungefly', 'ears', 'medallions', 'ice-cream-buckets'])('%s detail offers both actions and its saved wishlist opens the same item', category => {
  const item = referenceItemsFor(category)[0];
  const detail = wrap(<ReferenceItemDetail category={category} itemId={item.id} />);
  fireEvent.click(screen.getByTestId('button-toggle-reference'));
  expect(mocks.ownMutate.mock.calls[0][0]).toEqual({ itemId: item.id, data: { owned: true } });
  fireEvent.click(screen.getByTestId('button-toggle-reference-wishlist'));
  expect(mocks.wishMutate.mock.calls[0][0]).toEqual({ itemId: item.id, data: { wishlisted: true } });
  detail.unmount();
  mocks.wishlist = [{ itemId: item.id, category, wishlisted: true }];
  wrap(<ReferenceWishlistPage category={category} />);
  expect(screen.getByTestId(`link-collection-item-${item.id}`).getAttribute('href')).toBe(`/catalog/${category}/${item.id}`);
  expect(screen.getByRole('navigation', { name: 'My wish lists' }).querySelectorAll('a')).toHaveLength(7);
});

it('saved card actions show removal state after reloading persisted data', () => {
  mocks.owned = [{ itemId: pin.id, category: 'pins', owned: true }];
  mocks.wishlist = [{ itemId: pin.id, category: 'pins', wishlisted: true }];
  wrap(<ReferenceCard item={pin} index={0} />);
  fireEvent.click(screen.getByRole('button', { name: 'In my collection · Remove' }));
  expect(mocks.ownMutate.mock.calls[0][0]).toEqual({ itemId: pin.id, data: { owned: false } });
  fireEvent.click(screen.getByRole('button', { name: 'On my wish list · Remove' }));
  expect(mocks.wishMutate.mock.calls[0][0]).toEqual({ itemId: pin.id, data: { wishlisted: false } });
});

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mocks = vi.hoisted(() => ({
  wishlist: [] as { itemId: string; category: string; wishlisted: boolean }[],
  owned: [] as { itemId: string; category: string; owned: boolean }[],
  wishMutate: vi.fn(), ownMutate: vi.fn(),
}));
vi.mock('@workspace/api-client-react', () => ({
  useGetMyReferenceWishlist: () => ({ data: mocks.wishlist, isLoading: false, isError: false }),
  useSetReferenceWishlistItem: () => ({ mutate: mocks.wishMutate }),
  getGetMyReferenceWishlistQueryKey: () => ['/wish'],
  useGetMyReferenceCollection: () => ({ data: mocks.owned, isLoading: false, isError: false }),
  useSetReferenceCollectionItem: () => ({ mutate: mocks.ownMutate }),
  getGetMyReferenceCollectionQueryKey: () => ['/owned'],
  getGetMemberReferenceCollectionQueryKey: () => ['/member-owned'],
}));
import { ReferenceItemDetail } from './ReferenceItemDetail';
import { PinWishlist, PinWishlistPage, ReferenceWishlistPage } from './ReferenceWishlist';
import { ReferenceCard } from './CatalogChooser';
import { referenceItemsFor } from '@/lib/referenceCatalog';

const pin = referenceItemsFor('pins')[0];
const wrap = (ui: React.ReactNode) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
afterEach(() => { cleanup(); mocks.wishlist = []; mocks.owned = []; vi.clearAllMocks(); });

it('pin page offers independent Pin Board and wish list actions', () => {
  wrap(<ReferenceItemDetail category="pins" itemId={pin.id} />);
  expect(screen.getByTestId('text-reference-name').textContent).toBe(pin.name);
  expect(screen.getByTestId('button-toggle-reference').textContent).toContain('Add to my Pin Board');
  fireEvent.click(screen.getByTestId('button-toggle-reference-wishlist'));
  expect(mocks.wishMutate.mock.calls[0][0]).toEqual({ itemId: pin.id, data: { wishlisted: true } });
  expect(mocks.ownMutate).not.toHaveBeenCalled();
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
  expect(screen.getByRole('link', { name: 'Pins' }).getAttribute('href')).toBe('/wishlist/pins');
  expect(screen.getByRole('link', { name: 'Pins' }).getAttribute('aria-current')).toBe('page');
  expect(screen.getByRole('link', { name: 'Buckets' }).getAttribute('href')).toBe('/wishlist');
  expect(screen.getByRole('heading', { name: 'My pin wish list' })).toBeTruthy();
});

it.each(['pins', 'sippers', 'loungefly', 'ears', 'medallions'])('%s catalog card has working collection/wishlist buttons and a detail link', category => {
  const item = referenceItemsFor(category)[0];
  wrap(<ReferenceCard item={item} index={0} />);
  expect(screen.getByTestId(`link-reference-${item.id}`).getAttribute('href')).toBe(`/catalog/${category}/${item.id}`);
  fireEvent.click(screen.getByRole('button', { name: 'Add to my collection' }));
  expect(mocks.ownMutate.mock.calls[0][0]).toEqual({ itemId: item.id, data: { owned: true } });
  fireEvent.click(screen.getByRole('button', { name: 'Add to my wish list' }));
  expect(mocks.wishMutate.mock.calls[0][0]).toEqual({ itemId: item.id, data: { wishlisted: true } });
});

it.each(['pins', 'sippers', 'loungefly', 'ears', 'medallions'])('%s detail offers both actions and its saved wishlist opens the same item', category => {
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
  expect(screen.getByRole('navigation', { name: 'My wish lists' }).querySelectorAll('a')).toHaveLength(6);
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

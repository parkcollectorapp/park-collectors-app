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
import { PinWishlist, PinWishlistPage } from './ReferenceWishlist';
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

import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Listing } from '@workspace/api-client-react';
import { availableSaleCount, MarketplaceCountBadge } from './MarketplaceCountBadge';

const mocks = vi.hoisted(() => ({ result: { data: undefined as Listing[] | undefined, isError: false } }));
vi.mock('@workspace/api-client-react', () => ({
  getGetListingsQueryKey: () => ['/api/collectors/listings'],
  useGetListings: () => mocks.result,
}));
afterEach(() => { cleanup(); mocks.result = { data: undefined, isError: false }; });
const listing = (type: Listing['type'], status?: string): Listing => ({
  id: '1', bucketId: '311', bucketName: 'Mickey Elf', memberId: 'seller',
  memberName: 'Seller', type, status, reviewStatus: 'approved', price: 30, condition: 'Excellent',
  notes: '', createdAt: '2026-10-27T12:00:00Z',
});

describe('Marketplace menu count', () => {
  it('counts only owner-approved sale listings', () => {
    expect(availableSaleCount([
      listing('sale'), { ...listing('sale'), reviewStatus: 'pending' }, { ...listing('both'), reviewStatus: 'rejected' },
      { ...listing('sale'), reviewStatus: undefined },
    ])).toBe(1);
  });
  it('counts sale and sale-or-trade offers, including multiple sellers of the same design', () => {
    expect(availableSaleCount([
      listing('sale', 'listed'), listing('both', 'listed'), listing('sale'),
      listing('trade', 'listed'), listing('sale', 'sold'), listing('sale', 'reserved'),
    ])).toBe(3);
  });
  it('shows the actual count, including zero, and updates after listings refresh', () => {
    mocks.result.data = [listing('sale')];
    const view = render(<MarketplaceCountBadge enabled />);
    expect(screen.getByLabelText('1 bucket listed for sale').textContent).toBe('1');
    mocks.result.data = [];
    view.rerender(<MarketplaceCountBadge enabled />);
    expect(screen.getByLabelText('0 buckets listed for sale').textContent).toBe('0');
  });
  it('does not invent a zero while loading, on failure, or for logged-out visitors', () => {
    const view = render(<MarketplaceCountBadge enabled />);
    expect(screen.queryByTestId('badge-marketplace-count')).toBeNull();
    mocks.result = { data: [listing('sale')], isError: true };
    view.rerender(<MarketplaceCountBadge enabled />);
    expect(screen.queryByTestId('badge-marketplace-count')).toBeNull();
    mocks.result.isError = false;
    view.rerender(<MarketplaceCountBadge enabled={false} />);
    expect(screen.queryByTestId('badge-marketplace-count')).toBeNull();
  });
});

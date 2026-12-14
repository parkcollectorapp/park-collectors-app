import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { MarketplaceOrder } from '@workspace/api-client-react';
import { folderForOrder, OrderFolders } from './OrderFolders';

afterEach(cleanup);
const order = (changes: Partial<MarketplaceOrder> = {}) => ({
  id: 'purchase', bucketName: 'Test bucket', state: 'shipped', review: null,
  buyerAcceptedDelivery: false, deliveredAt: null, releasedAt: null,
  manuallyArchived: false, manualArchivedAt: null, ...changes,
}) as MarketplaceOrder;
const completed = order({
  state: 'released', buyerAcceptedDelivery: true,
  deliveredAt: '2026-11-12T12:00:00Z', releasedAt: '2026-11-12T13:00:00Z',
  review: { id: 'review', rating: 5, comment: '', reviewerName: 'Buyer', createdAt: '2026-11-12', isAutomatic: false },
});
const renderOrder = (value: MarketplaceOrder) => <article key={value.id}>{value.bucketName}</article>;

describe('saved order folder rules', () => {
  it('archives after a recorded payout and buyer acceptance or automatic feedback', () => {
    expect(folderForOrder(completed)).toBe('past');
    for (const missing of [
      { releasedAt: null },
      { deliveredAt: null },
      { buyerAcceptedDelivery: false }, { state: 'delivered' }, { state: 'refund_pending' },
    ]) expect(folderForOrder({ ...completed, ...missing })).toBe('current');
    expect(folderForOrder({ ...completed, buyerAcceptedDelivery: false, review: {
      id: 'automatic', rating: 5, comment: '', reviewerName: 'Automatic feedback', createdAt: '2026-11-13', isAutomatic: true,
    } })).toBe('past');
    expect(folderForOrder({ ...completed, review: null })).toBe('past');
  });
  it('keeps owner-recorded external completions in Past without changing Stripe state', () => {
    expect(folderForOrder({ ...completed, state: 'paid', releasedAt: null, manuallyArchived: true })).toBe('past');
    expect(folderForOrder({ ...completed, state: 'refunded', manuallyArchived: true })).toBe('cancelled');
  });
  it('does not infer a payout from delivery or a Stripe transfer ID alone', () => {
    expect(folderForOrder({ ...completed, releasedAt: null, transferId: 'tr_pending' })).toBe('current');
    // Zero-net releases can be recorded without a Stripe transfer.
    expect(folderForOrder({ ...completed, transferId: null })).toBe('past');
  });
  it.each(['canceled', 'cancelled', 'refunded'])('keeps %s history in cancelled orders', state => {
    expect(folderForOrder({ ...completed, state })).toBe('cancelled');
  });
  it('keeps unresolved delivery issues in current orders', () => {
    expect(folderForOrder({ ...completed, deliveryIssue: {
      category: 'damaged', details: 'Needs review', reportedAt: '2026-11-12', resolvedAt: null, resolution: null,
    } })).toBe('current');
  });
});

describe('order folder navigation', () => {
  const rows = [
    order({ id: 'active', bucketName: 'Current purchase' }),
    { ...completed, id: 'past', bucketName: 'Finished purchase' },
    order({ id: 'cancelled', bucketName: 'Cancelled purchase', state: 'canceled' }),
  ];
  it('shows folder counts, defaults to current, and retains full past/cancelled cards', () => {
    render(<OrderFolders orders={rows} renderOrder={renderOrder} />);
    expect(screen.getByRole('button', { name: 'Current orders (1)' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('Current purchase')).toBeTruthy();
    expect(screen.queryByText('Finished purchase')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Past orders (1)' }));
    expect(screen.getByText('Finished purchase')).toBeTruthy();
    expect(screen.queryByText('Current purchase')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelled orders (1)' }));
    expect(screen.getByText('Cancelled purchase')).toBeTruthy();
  });
  it.each(['past', 'cancelled'])('opens the correct folder for a deep-linked %s order', target => {
    render(<OrderFolders orders={rows} targetId={target} renderOrder={renderOrder} />);
    expect(screen.getByText(target === 'past' ? 'Finished purchase' : 'Cancelled purchase')).toBeTruthy();
  });
  it('moves an order from current as soon as payout release is recorded', () => {
    const { rerender } = render(<OrderFolders orders={[{ ...completed, state: 'delivered', releasedAt: null, review: null }]} renderOrder={renderOrder} />);
    expect(screen.getByText('Test bucket')).toBeTruthy();
    rerender(<OrderFolders orders={[{ ...completed, review: null }]} renderOrder={renderOrder} />);
    expect(screen.queryByText('Test bucket')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Past orders (1)' }));
    expect(screen.getByText('Test bucket')).toBeTruthy();
  });
  it('keeps empty folders navigable and handles an unknown deep link', () => {
    render(<OrderFolders orders={[]} targetId="missing" renderOrder={renderOrder} />);
    expect(screen.getByText(/No current orders/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Past orders (0)' }));
    expect(screen.getByText(/No past orders yet/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancelled orders (0)' }));
    expect(screen.getByText(/No cancelled orders/)).toBeTruthy();
  });
});

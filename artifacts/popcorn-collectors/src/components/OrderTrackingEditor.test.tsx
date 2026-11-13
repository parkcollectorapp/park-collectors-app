import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MarketplaceOrder } from '@workspace/api-client-react';

const mocks = vi.hoisted(() => ({
  mutate: vi.fn(), setQueryData: vi.fn(), invalidateQueries: vi.fn(),
  pending: false,
}));
vi.mock('@tanstack/react-query', () => ({ useQueryClient: () => mocks }));
vi.mock('@workspace/api-client-react', () => ({
  useUpdateOrderTracking: () => ({ mutate: mocks.mutate, isPending: mocks.pending }),
  getGetMarketplaceOrdersQueryKey: () => ['orders'],
  getGetOrderTrackingQueryKey: (id: string) => ['tracking', id],
}));
vi.mock('./CollectorProfileGate', () => ({ apiFailure: (error: unknown) => ({ data: error }) }));
import { OrderTrackingEditor } from './OrderTrackingEditor';

const order = {
  id: 'order', state: 'shipped', carrier: 'USPS', trackingNumber: '9334 6110 4390 0247 9821 24',
} as MarketplaceOrder;
beforeEach(() => { vi.clearAllMocks(); mocks.pending = false; });
afterEach(cleanup);

describe('owner tracking corrections', () => {
  it('hides controls from non-owners and unavailable orders', () => {
    const { rerender } = render(<OrderTrackingEditor order={order} isOwner={false} />);
    expect(screen.queryByText('Edit tracking')).toBeNull();
    rerender(<OrderTrackingEditor order={{ ...order, state: 'refunded' }} isOwner />);
    expect(screen.queryByText('Edit tracking')).toBeNull();
    rerender(<OrderTrackingEditor order={{ ...order, labelState: 'review' }} isOwner />);
    expect(screen.queryByText('Edit tracking')).toBeNull();
  });
  it('prefills tracking, strips spaces, updates orders and refreshes tracking on success', () => {
    render(<OrderTrackingEditor order={order} isOwner />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit tracking' }));
    expect((screen.getByLabelText('Tracking number') as HTMLInputElement).value).toBe(order.trackingNumber);
    fireEvent.click(screen.getByRole('button', { name: 'Save tracking' }));
    expect(mocks.mutate.mock.calls[0][0]).toEqual({
      id: 'order', data: { carrier: 'USPS', trackingNumber: '9334611043900247982124' },
    });
    const updated = { ...order, trackingNumber: '9334611043900247982124' };
    act(() => mocks.mutate.mock.calls[0][1].onSuccess(updated));
    expect(screen.getByRole('status').textContent).toMatch(/saved without spaces/);
    expect(mocks.setQueryData.mock.calls[0][1]([order])).toEqual([updated]);
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['orders'] });
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({ queryKey: ['tracking', 'order'] });
  });
  it('does not save invalid input and preserves input after a server error', () => {
    render(<OrderTrackingEditor order={order} isOwner />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit tracking' }));
    fireEvent.change(screen.getByLabelText('Tracking number'), { target: { value: 'bad!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save tracking' }));
    expect(mocks.mutate).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toMatch(/5–50/);
    fireEvent.change(screen.getByLabelText('Tracking number'), { target: { value: '12345678' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save tracking' }));
    act(() => mocks.mutate.mock.calls[0][1].onError({ error: 'Owner access required.' }));
    expect(screen.getByRole('alert').textContent).toBe('Owner access required.');
    expect((screen.getByLabelText('Tracking number') as HTMLInputElement).value).toBe('12345678');
  });
  it('cancels without saving and reopens using current order data', () => {
    const { rerender } = render(<OrderTrackingEditor order={order} isOwner />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit tracking' }));
    fireEvent.change(screen.getByLabelText('Tracking number'), { target: { value: '12345678' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(mocks.mutate).not.toHaveBeenCalled();
    rerender(<OrderTrackingEditor order={{ ...order, trackingNumber: '87654321' }} isOwner />);
    fireEvent.click(screen.getByRole('button', { name: 'Edit tracking' }));
    expect((screen.getByLabelText('Tracking number') as HTMLInputElement).value).toBe('87654321');
  });
});

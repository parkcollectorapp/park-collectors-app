import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

const hook = vi.hoisted(() => ({
  result: {} as Record<string, unknown>,
  refetch: vi.fn(),
  use: vi.fn(),
}));
vi.mock('@workspace/api-client-react', async original => ({
  ...await original<object>(),
  useGetOrderTracking: (...args: unknown[]) => { hook.use(...args); return { refetch: hook.refetch, ...hook.result }; },
}));
import { OrderTracking } from './OrderTracking';

afterEach(() => { cleanup(); hook.result = {}; hook.use.mockClear(); });
const order = { id: 'test', state: 'shipped', carrier: 'USPS', trackingNumber: '9400 1111 2222' };
const progress = {
  status: 'in_transit', estimatedDelivery: '2026-11-15T20:00:00Z',
  updatedAt: '2026-11-12T10:00:00Z', checkedAt: '2026-11-12T10:05:00Z',
  message: null, testMode: false, events: [
    { status: 'in_transit', message: 'Arrived at facility', location: 'Orlando, FL, US', occurredAt: '2026-11-12T10:00:00Z' },
    { status: 'pre_transit', message: 'Shipping label created', location: null, occurredAt: null },
  ],
};
describe('in-app order tracking', () => {
  it('shows status, estimated arrival and history without any outbound link', () => {
    hook.result = { data: progress };
    render(<OrderTracking order={order} />);
    expect(screen.getByText('USPS')).toBeTruthy();
    expect(screen.getByText(order.trackingNumber)).toBeTruthy();
    expect(screen.getByText('In transit')).toBeTruthy();
    expect(screen.getByText('Estimated arrival:')).toBeTruthy();
    expect(screen.getByText('Arrived at facility')).toBeTruthy();
    expect(screen.getByText('Orlando, FL, US')).toBeTruthy();
    expect(screen.queryByRole('link')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Refresh tracking' }));
    expect(hook.refetch).toHaveBeenCalled();
    expect(hook.use.mock.calls[0][1].query).toMatchObject({ enabled: true, refetchInterval: 300_000, retry: false });
  });
  it('shows carrier delivery separately from the buyer confirmation', () => {
    hook.result = { data: { ...progress, status: 'delivered' } };
    render(<OrderTracking order={{ ...order, state: 'paid' }} />);
    expect(screen.getByText('Carrier reports delivered — buyer confirmation pending')).toBeTruthy();
    expect(screen.queryByText(/awaiting shipment confirmation/)).toBeNull();
    expect(screen.getByText(/confirm only after receiving and inspecting the item/)).toBeTruthy();
    expect(screen.getByText(/does not release seller funds/)).toBeTruthy();
    expect(screen.queryByText('Receipt confirmed for this order.')).toBeNull();
  });
  it('keeps shipment-confirmation guidance when tracking has not reported delivery', () => {
    hook.result = { data: progress };
    render(<OrderTracking order={{ ...order, state: 'paid' }} />);
    expect(screen.getByText(/awaiting shipment confirmation/)).toBeTruthy();
    expect(screen.getByText('In transit')).toBeTruthy();
  });
  it('disables lookups without tracking and explains the waiting state', () => {
    render(<OrderTracking order={{ ...order, carrier: null, trackingNumber: null }} />);
    expect(hook.use.mock.calls[0][1].query.enabled).toBe(false);
    expect(screen.getByText(/Tracking hasn’t been added yet/)).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('shows a useful loading state', () => {
    hook.result = { isLoading: true, isFetching: true };
    render(<OrderTracking order={order} />);
    expect(screen.getByRole('status').textContent).toMatch(/Loading carrier/);
    expect(screen.getByRole('button').hasAttribute('disabled')).toBe(true);
  });
  it('keeps existing progress while explaining a failed refresh', () => {
    hook.result = { isError: true, data: progress };
    render(<OrderTracking order={order} />);
    expect(screen.getByRole('alert').textContent).toMatch(/temporarily unavailable/);
    expect(screen.getByText('In transit')).toBeTruthy();
  });
  it('clearly distinguishes simulated tracking and missing carrier scans', () => {
    hook.result = { data: { ...progress, testMode: true, events: [], message: 'No scans yet' } };
    render(<OrderTracking order={{ ...order, state: 'released' }} />);
    expect(screen.getByText(/simulated carrier updates/)).toBeTruthy();
    expect(screen.getByText('No scans yet')).toBeTruthy();
    expect(screen.getByText('Receipt confirmed for this order.')).toBeTruthy();
  });
  it('uses a fresh cache identity after a tracking number changes', () => {
    const { rerender } = render(<OrderTracking order={order} />);
    const first = hook.use.mock.calls[0][1].query.queryKey;
    rerender(<OrderTracking order={{ ...order, trackingNumber: 'NEW123' }} />);
    expect(hook.use.mock.calls.at(-1)![1].query.queryKey).not.toEqual(first);
  });
  it('explains missing direct carrier access without claiming to have checked live tracking', () => {
    hook.result = { data: { ...progress, status: 'not_connected', events: [], estimatedDelivery: null,
      updatedAt: null, message: 'Your tracking number is saved. No paid tracking lookup was made.' } };
    render(<OrderTracking order={order} />);
    expect(screen.getByText('Live tracking not connected')).toBeTruthy();
    expect(screen.getByText(/No paid tracking lookup was made/)).toBeTruthy();
    expect(screen.queryByText('Estimated arrival:')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });
});

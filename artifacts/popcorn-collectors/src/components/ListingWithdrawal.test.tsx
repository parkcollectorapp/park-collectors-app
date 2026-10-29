import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Listing, ListingWithdrawal } from '@workspace/api-client-react';
import { ListingWithdrawalDialog, canWithdraw, validateWithdrawal } from './ListingWithdrawalDialog';
import { ListingWithdrawalReport, tallyBySeller } from './ListingWithdrawalReport';

const mocks = vi.hoisted(() => ({ mutate: vi.fn(), report: undefined as unknown, isError: false }));
vi.mock('@workspace/api-client-react', () => ({
  getGetListingsQueryKey: () => ['/api/collectors/listings'],
  getGetMyShelfQueryKey: () => ['/api/collectors/shelf'],
  getGetAdminStatsQueryKey: () => ['/api/collectors/admin/stats'],
  getGetListingWithdrawalReportQueryKey: (p: unknown) => ['/api/collectors/admin/listing-withdrawals', p],
  useDeleteListing: () => ({ mutate: mocks.mutate, isPending: false }),
  useGetListingWithdrawalReport: () => ({ data: mocks.report, isLoading: false, isError: mocks.isError, isFetching: false, refetch: vi.fn(), dataUpdatedAt: 0 }),
}));
vi.mock('@/components/CollectorProfileGate', () => ({ apiFailure: (e: { data?: unknown }) => e }));

const listing = { id: 'l1', bucketName: 'Mickey Elf', status: 'listed' } as Listing;
const wrap = (ui: ReactElement) => render(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
afterEach(() => { cleanup(); mocks.mutate.mockReset(); mocks.report = undefined; mocks.isError = false; });

const rec = (over: Partial<ListingWithdrawal>): ListingWithdrawal => ({ id: 'w1', listingId: 'l1', memberId: 'a', memberName: 'Rosalind Pike', itemName: 'Mickey Elf', action: 'canceled', reason: 'damaged', note: '', removedAt: '2026-02-03T10:00:00Z', ...over } as ListingWithdrawal);

describe('withdrawal rules', () => {
  it('requires a reason and an explanation for Other', () => {
    expect(validateWithdrawal('', '')).toMatch(/reason/);
    expect(validateWithdrawal('other', '   ')).toMatch(/explain/);
    expect(validateWithdrawal('other', 'Gifted it')).toBe('');
    expect(validateWithdrawal('damaged', '')).toBe('');
  });
  it('only allows listed listings', () => {
    expect(canWithdraw({ status: 'listed' })).toBe(true);
    expect(canWithdraw({ status: 'reserved' })).toBe(false);
    expect(canWithdraw({ status: 'paid' })).toBe(false);
  });
  it('tallies listing records per seller', () => {
    const t = tallyBySeller([rec({}), rec({ id: 2, action: 'deleted' }), rec({ id: 3, memberId: 'b', memberName: 'Ada' })]);
    expect(t[0]).toMatchObject({ memberId: 'a', canceled: 1, deleted: 1, total: 2 });
    expect(t[1]).toMatchObject({ memberId: 'b', total: 1 });
  });
});

describe('ListingWithdrawalDialog', () => {
  it('blocks submit without a reason and does not call the API', () => {
    wrap(<ListingWithdrawalDialog listing={listing} onClose={vi.fn()} />);
    fireEvent.click(screen.getByTestId('button-confirm-withdraw'));
    expect(screen.getByTestId('text-withdraw-error')).toBeTruthy();
    expect(mocks.mutate).not.toHaveBeenCalled();
  });
  it('sends action, reason and note; closes only on success', () => {
    const onClose = vi.fn();
    wrap(<ListingWithdrawalDialog listing={listing} onClose={onClose} />);
    fireEvent.click(screen.getByTestId('radio-action-deleted'));
    fireEvent.click(screen.getByTestId('radio-reason-other'));
    fireEvent.change(screen.getByTestId('input-withdraw-note'), { target: { value: ' Traded at park ' } });
    fireEvent.click(screen.getByTestId('button-confirm-withdraw'));
    expect(mocks.mutate).toHaveBeenCalledWith({ id: 'l1', data: { action: 'deleted', reason: 'other', note: 'Traded at park' } }, expect.anything());
    expect(onClose).not.toHaveBeenCalled();
    mocks.mutate.mock.calls[0][1].onSuccess();
    expect(onClose).toHaveBeenCalled();
  });
  it('shows server errors and stays open', () => {
    const onClose = vi.fn();
    wrap(<ListingWithdrawalDialog listing={listing} onClose={onClose} />);
    fireEvent.click(screen.getByTestId('radio-reason-damaged'));
    fireEvent.click(screen.getByTestId('button-confirm-withdraw'));
    act(() => mocks.mutate.mock.calls[0][1].onError({ data: { error: 'Listing is reserved' } }));
    expect(screen.getByTestId('text-withdraw-error').textContent).toContain('reserved');
    expect(onClose).not.toHaveBeenCalled();
  });
  it('refuses reserved listings', () => {
    wrap(<ListingWithdrawalDialog listing={{ ...listing, status: 'reserved' }} onClose={vi.fn()} />);
    expect(screen.getByTestId('text-withdraw-blocked')).toBeTruthy();
    expect(screen.queryByTestId('button-confirm-withdraw')).toBeNull();
  });
});

describe('ListingWithdrawalReport', () => {
  it('shows an empty state', () => {
    mocks.report = { year: 2026, quarter: null, timezone: 'UTC', records: [] };
    wrap(<ListingWithdrawalReport ownerId="o" />);
    expect(screen.getByTestId('empty-withdrawals').textContent).toContain('Full year 2026');
  });
  it('shows per seller counts and details', () => {
    mocks.report = { year: 2026, quarter: 1, timezone: 'UTC', records: [rec({ note: 'Cracked lid' }), rec({ id: 2, action: 'deleted', reason: 'sold_elsewhere' })] };
    wrap(<ListingWithdrawalReport ownerId="o" />);
    expect(screen.getByTestId('total-withdraw-canceled').textContent).toBe('1');
    expect(screen.getByTestId('total-withdraw-deleted').textContent).toBe('1');
    fireEvent.click(screen.getByTestId('button-withdraw-details-a'));
    expect(screen.getByText('Cracked lid')).toBeTruthy();
    expect(screen.getByText('Sold somewhere else')).toBeTruthy();
  });
  it('shows an error state', () => {
    mocks.isError = true;
    wrap(<ListingWithdrawalReport ownerId="o" />);
    expect(screen.getByTestId('button-retry-withdrawals')).toBeTruthy();
  });
});

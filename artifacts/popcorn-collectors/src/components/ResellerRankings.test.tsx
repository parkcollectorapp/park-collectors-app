import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ResellerRankingsView } from './ResellerRankings';

const r = (memberId: string, rank: number | null, itemsSold: number, completedSales = 1) => ({ memberId, name: `Seller ${memberId}`, rank, itemsSold, completedSales });
afterEach(cleanup);

describe('reseller rankings', () => {
  it('shows loading skeleton', () => {
    render(<ResellerRankingsView isLoading isError={false} retry={() => {}} />);
    expect(screen.getByTestId('loading-reseller-rankings')).toBeTruthy();
  });
  it('shows error with retry', () => {
    const retry = vi.fn();
    render(<ResellerRankingsView isLoading={false} isError retry={retry} />);
    fireEvent.click(screen.getByTestId('button-reseller-rankings-retry'));
    expect(retry).toHaveBeenCalled();
  });
  it('shows empty state with no fake entries and unranked self', () => {
    render(<ResellerRankingsView isLoading={false} isError={false} retry={() => {}} data={{ rankings: [], yourRank: r('me', null, 0, 0) }} />);
    expect(screen.getByTestId('empty-reseller-rankings')).toBeTruthy();
    expect(screen.queryAllByRole('listitem')).toHaveLength(0);
    expect(screen.getByTestId('card-your-reseller-rank').textContent).toMatch(/Not ranked yet/);
    expect(screen.getByTestId('card-your-reseller-rank').textContent).toMatch(/0 sold/);
  });
  it('renders ties sharing a rank, profile links, and own row highlight', () => {
    render(<ResellerRankingsView isLoading={false} isError={false} retry={() => {}} data={{ rankings: [r('a', 1, 9, 4), r('b', 2, 5), r('c', 2, 5)], yourRank: r('c', 2, 5) }} />);
    expect(screen.getByTestId('text-reseller-rank-b').textContent).toBe('2');
    expect(screen.getByTestId('text-reseller-rank-c').textContent).toBe('2');
    expect(screen.getByTestId('row-reseller-c').getAttribute('aria-current')).toBe('true');
    expect(screen.getByTestId('row-reseller-a').getAttribute('aria-current')).toBeNull();
    expect(screen.getByTestId('link-reseller-a').getAttribute('href')).toContain('/members/a');
    expect(screen.getByText('4 completed orders')).toBeTruthy();
    expect(screen.queryByTestId('card-your-reseller-rank')).toBeNull();
    expect(screen.getByTestId('text-reseller-rankings-basis').textContent).toMatch(/Sets count every item/);
  });
  it('pins own rank when below top 50', () => {
    render(<ResellerRankingsView isLoading={false} isError={false} retry={() => {}} data={{ rankings: [r('a', 1, 9)], yourRank: r('me', 73, 2, 2) }} />);
    const card = screen.getByTestId('card-your-reseller-rank');
    expect(card.textContent).toMatch(/#73/);
    expect(card.textContent).toMatch(/2 items sold/);
    expect(screen.queryByTestId('row-reseller-me')).toBeNull();
  });
});

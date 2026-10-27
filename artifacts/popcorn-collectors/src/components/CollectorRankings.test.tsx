import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { CollectorRankingsView } from './CollectorRankings';

const e = (id: string, rank: number, share = true) => ({ id, name: `Name ${id}`, rank, ownedCount: 10 - rank, percentage: 0, freeYearMember: false, shareCollection: share });
afterEach(cleanup);
describe('collector rankings', () => {
  it('lists entries, links profiles, highlights own row', () => {
    render(<CollectorRankingsView isLoading={false} isError={false} retry={() => {}} data={{ catalogTotal: 40, entries: [e('a', 1), e('b', 2), e('c', 2)], yourRank: e('b', 2) }} />);
    expect(screen.getByTestId('row-rank-b').getAttribute('aria-current')).toBe('true');
    expect(screen.getByTestId('row-rank-a').getAttribute('aria-current')).toBeNull();
    expect(screen.getByTestId('link-rank-a').getAttribute('href')).toContain('/members/a');
    expect(screen.getByTestId('text-rankings-basis').textContent).toMatch(/share their collections/);
    expect(screen.getAllByText('20.0%').length).toBeGreaterThan(0);
  });
  it('pins private self rank with sharing prompt', () => {
    render(<CollectorRankingsView isLoading={false} isError={false} retry={() => {}} data={{ catalogTotal: 40, entries: [e('a', 1)], yourRank: e('me', 4, false) }} />);
    expect(screen.getByTestId('card-your-rank').textContent).toMatch(/PRIVATE/);
    expect(screen.queryByTestId('row-rank-me')).toBeNull();
    expect(screen.getByTestId('link-enable-sharing').getAttribute('href')).toContain('/account');
  });
  it('shows empty state and retry', () => {
    render(<CollectorRankingsView isLoading={false} isError={false} retry={() => {}} data={{ catalogTotal: 40, entries: [], yourRank: e('me', 1, false) }} />);
    expect(screen.getByTestId('empty-rankings')).toBeTruthy();
    cleanup();
    const retry = vi.fn();
    render(<CollectorRankingsView isLoading={false} isError retry={retry} />);
    fireEvent.click(screen.getByTestId('button-rankings-retry'));
    expect(retry).toHaveBeenCalled();
  });
});

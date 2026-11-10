import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Bucket } from '@workspace/api-client-react';
import { NewReleaseFeed, upcomingReferenceReleases } from './NewReleaseFeed';
vi.mock('./ReferenceItemActions', () => ({ ReferenceItemActions: () => null }));

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('main New Releases feed', () => {
  it('shows the owner-announced Santa Mickey Sipper without claiming an on-sale date or inventing a source link', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-10T17:00:00Z'));
    expect(upcomingReferenceReleases().filter(item => item.id === 'sipper-2026-santa-mickey')).toHaveLength(1);
    render(<NewReleaseFeed buckets={[]} renderBucket={() => null} />);
    fireEvent.click(screen.getByRole('button', { name: /^Sippers,/ }));
    expect(screen.getByTestId('link-reference-sipper-2026-santa-mickey').textContent).toBe('Santa Mickey Sipper');
    expect(screen.getByTestId('text-availability-sipper-2026-santa-mickey').textContent)
      .toBe('Announced November 10, 2026 · Release date TBA');
    expect(screen.queryByTestId('link-source-sipper-2026-santa-mickey')).toBeNull();
    expect(screen.getByTestId('img-missing-sipper-2026-santa-mickey')).toBeTruthy();
  });
  it('shows Stitch alongside bucket announcements and links to its sipper page', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-04T17:00:00Z'));
    const buckets = [
      { id: '367', name: 'Holiday Train', releaseDate: null },
      { id: '368', name: 'Toy Story Gingerbread House', releaseDate: null },
    ] as Bucket[];
    render(<NewReleaseFeed buckets={buckets} renderBucket={bucket => <article>{bucket.name}</article>} />);
    expect(screen.getByText('Holiday Train')).toBeTruthy();
    expect(screen.getByText('Toy Story Gingerbread House')).toBeTruthy();
    expect(document.querySelectorAll('.bucket-grid > div')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: /^Sippers,/ }));
    expect(screen.getByRole('link', { name: 'Stitch Christmas Tree Sipper' }).getAttribute('href'))
      .toBe('/catalog/sippers/sipper-2026-stitch-christmas-tree');
    expect(screen.getAllByText('Expected release November 6, 2026').length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole('button', { name: /^Pins,/ }));
    expect(screen.getByTestId('link-reference-pin-2026-nov-jollywood-nights').getAttribute('href'))
      .toBe('/catalog/pins/pin-2026-nov-jollywood-nights');
  });

  it('keeps dated releases through their release month in Eastern time', () => {
    expect(upcomingReferenceReleases(new Date('2026-11-06T05:00:00Z')).map(item => item.id))
      .toContain('sipper-2026-stitch-christmas-tree');
    expect(upcomingReferenceReleases(new Date('2026-12-01T04:59:00Z')).map(item => item.id))
      .toContain('sipper-2026-stitch-christmas-tree');
    expect(upcomingReferenceReleases(new Date('2026-12-01T05:00:00Z')).map(item => item.id))
      .not.toContain('sipper-2026-stitch-christmas-tree');
  });

  it('filters each category, handles empty categories, and has no mixed All view', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-04T17:00:00Z'));
    render(<NewReleaseFeed buckets={[{ id: '367', name: 'Holiday Train', releaseDate: null } as Bucket]}
      renderBucket={bucket => <article>{bucket.name}</article>} />);
    for (const label of ['Buckets', 'Sippers', 'Pins', 'Loungefly', 'Ears', 'Medallions']) {
      const button = screen.getByRole('button', { name: new RegExp(`^${label},`) });
      fireEvent.click(button);
      expect(button.getAttribute('aria-pressed')).toBe('true');
      const expected = label === 'Buckets' ? 1 : upcomingReferenceReleases()
        .filter(item => item.category === label.toLowerCase()).length;
      expect(document.querySelectorAll('.bucket-grid > div')).toHaveLength(expected);
      expect(screen.getByTestId(`count-releases-${label.toLowerCase()}`).textContent).toBe(String(expected));
      if (!expected) expect(screen.getByRole('status').textContent).toContain('No current-month or upcoming');
      expect(Boolean(screen.queryByText('Holiday Train'))).toBe(label === 'Buckets');
    }
    expect(screen.queryByRole('button', { name: /^All/ })).toBeNull();
  });
});

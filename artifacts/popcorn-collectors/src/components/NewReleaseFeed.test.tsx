import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { Bucket } from '@workspace/api-client-react';
import { NewReleaseFeed, upcomingSippers } from './NewReleaseFeed';

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('main New Releases feed', () => {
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
    expect(screen.getByRole('link', { name: 'Stitch Christmas Tree Sipper' }).getAttribute('href'))
      .toBe('/catalog/sippers/sipper-2026-stitch-christmas-tree');
    expect(screen.getByText('Expected release November 6, 2026')).toBeTruthy();
    expect(document.querySelectorAll('.bucket-grid > div')).toHaveLength(3);
    expect(document.querySelector('.bucket-grid > div')?.textContent).toContain('Stitch Christmas Tree Sipper');
  });

  it('removes dated sippers on release day in Eastern time, not UTC', () => {
    expect(upcomingSippers(new Date('2026-11-06T04:59:00Z')).map(item => item.id))
      .toContain('sipper-2026-stitch-christmas-tree');
    expect(upcomingSippers(new Date('2026-11-06T05:00:00Z'))).toHaveLength(0);
  });
});

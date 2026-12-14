import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { Bucket, DynamicReferenceCatalogItem } from '@workspace/api-client-react';
import { NewReleaseFeed, upcomingReferenceReleases } from './NewReleaseFeed';
import { referenceCatalogItems } from '@/lib/referenceCatalog';
vi.mock('./ReferenceItemActions', () => ({ ReferenceItemActions: () => null }));

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('main New Releases feed', () => {
  it('excludes retailer-only November Loungefly releases from the catalog and New Releases', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-11T17:00:00Z'));
    const source='https://www.disneyfoodblog.com/2026/11/05/every-new-disney-loungefly-releasing-in-november-full-list-prices/';
    const additions=referenceCatalogItems.filter(item=>item.sourceUrl===source);
    expect(additions).toHaveLength(0);
    expect(upcomingReferenceReleases().filter(item=>item.sourceUrl===source)).toHaveLength(0);
    render(<NewReleaseFeed buckets={[]} renderBucket={()=>null}/>);
    fireEvent.click(screen.getByRole('button',{name:/^Loungefly,/}));
    expect(screen.queryByTestId('link-reference-2026-loungefly-november-retail-wall-e-eve')).toBeNull();
    const ownerApprovedOnlineSource='https://www.disneyfoodblog.com/2026/12/05/every-new-disney-loungefly-releasing-in-december-full-list-prices-2/';
    expect(referenceCatalogItems.filter(item=>/box[\s-]*lunch|hot[\s-]*topic/i.test(`${item.name} ${item.location} ${item.sourceUrl}`))
      .every(item=>item.sourceUrl===ownerApprovedOnlineSource)).toBe(true);
    expect(referenceCatalogItems.every(item=>item.resorts.length>0||item.id==='sipper-2026-santa-mickey'||item.id==='2026-electrical-water-pageant-mystery-pin-set'||item.id.startsWith('2026-loungefly-december-online-')||item.location.includes('D23 Expo 2026'))).toBe(true);
    expect(referenceCatalogItems.some(item=>item.location==='GameStop')).toBe(false);
    expect(referenceCatalogItems.some(item=>item.id==='sipper-2026-santa-mickey')).toBe(true);
    expect(upcomingReferenceReleases(new Date('2026-12-01T05:00:00Z')).filter(item=>item.sourceUrl===source)).toHaveLength(0);
    // The existing, different park castle design retains its stable identity.
    expect(referenceCatalogItems.find(item=>item.id==='2026-loungefly-041')?.name).toBe('Cinderella Castle Light-Up Loungefly Mini Backpack');
  });
  it('shows all owner-requested December online Loungefly releases without implying park availability', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-14T17:00:00Z'));
    const source = 'https://www.disneyfoodblog.com/2026/12/05/every-new-disney-loungefly-releasing-in-december-full-list-prices-2/';
    const items = referenceCatalogItems.filter(item => item.sourceUrl === source);
    expect(items).toHaveLength(17);
    expect(new Set(items.map(item => item.id)).size).toBe(17);
    expect(items.every(item => item.category === 'loungefly' && item.year === 2026 &&
      item.resorts.length === 0 && item.location.startsWith('Online — ') &&
      item.reportedOn === '2026-12-05' && item.releaseStatus === 'announced' &&
      item.imageUrl === '' && item.price !== null)).toBe(true);
    expect(upcomingReferenceReleases().filter(item => item.sourceUrl === source)).toHaveLength(17);
    render(<NewReleaseFeed buckets={[]} renderBucket={() => null} />);
    fireEvent.click(screen.getByRole('button', { name: /^Loungefly,/ }));
    for (const item of items) {
      expect(screen.getByTestId(`link-reference-${item.id}`).textContent).toBe(item.name);
      expect(screen.getByTestId(`link-source-${item.id}`).getAttribute('href')).toBe(source);
      expect(screen.getByTestId(`text-price-${item.id}`).textContent).toBe(item.price);
    }
    expect(upcomingReferenceReleases(new Date('2027-01-01T05:00:00Z'))
      .filter(item => item.sourceUrl === source && item.releaseDate !== null)).toHaveLength(0);
  });
  it('includes all eight sourced Disneyland medallions without inventing debut dates or duplicate IDs', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-11T17:00:00Z'));
    const source = 'https://wdwnt.com/2026/11/new-villains-and-pirates-of-the-caribbean-medallions-arrive-at-disneyland-resort/';
    const additions = referenceCatalogItems.filter(item => item.sourceUrl === source);
    expect(additions).toHaveLength(8);
    expect(new Set(additions.map(item => item.id)).size).toBe(8);
    for (const item of additions) {
      expect(referenceCatalogItems.filter(record => record.id === item.id)).toHaveLength(1);
      expect(item.category).toBe('medallions');
      expect(item.releaseDate).toBeNull();
      expect(item.releaseStatus).toBe('available');
      expect(item.reportedOn).toBe('2026-11-09');
      expect(item.price).toBe('$10');
      expect(item.notes).toContain('$35 for all four');
      expect(item.notes).toContain('source photos show all four designs');
      expect(upcomingReferenceReleases().some(record => record.id === item.id)).toBe(true);
    }
    expect(additions.filter(item => item.location.includes('Main Street Opera House'))).toHaveLength(4);
    expect(additions.filter(item => item.location.includes('Pieces of Eight'))).toHaveLength(4);
    render(<NewReleaseFeed buckets={[]} renderBucket={() => null} />);
    fireEvent.click(screen.getByRole('button', { name: /^Medallions,/ }));
    for (const item of additions) {
      expect(screen.getByTestId(`link-reference-${item.id}`).getAttribute('href')).toBe(`/catalog/medallions/${item.id}`);
      expect(screen.getByTestId(`text-availability-${item.id}`).textContent).toBe('Reported available November 9, 2026');
      expect(screen.getByTestId(`link-source-${item.id}`).getAttribute('href')).toBe(source);
    }
    const nextMonth = upcomingReferenceReleases(new Date('2026-12-01T05:00:00Z'));
    expect(nextMonth.filter(item => item.sourceUrl === source)).toHaveLength(0);
  });
  it('keeps the Christmas party ears but removes the owner-excluded Loungefly bag', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-11T17:00:00Z'));
    const ears = '2026-ears-mickeys-very-merry-christmas-party';
    const bag = '2026-loungefly-mickeys-very-merry-christmas-party';
    expect(upcomingReferenceReleases().filter(item => item.id === ears)).toHaveLength(1);
    expect(upcomingReferenceReleases().filter(item => item.id === bag)).toHaveLength(0);
    render(<NewReleaseFeed buckets={[]} renderBucket={() => null} />);
    fireEvent.click(screen.getByRole('button', { name: /^Ears,/ }));
    expect(screen.getByTestId(`text-availability-${ears}`).textContent).toBe('Released November 8, 2026');
    expect(screen.getByTestId(`text-price-${ears}`).textContent).toBe('$46.99');
    expect(screen.getByTestId(`img-reference-${ears}`).getAttribute('src')).toContain('2026-WDW-MVMCP-Merch-6');
    expect(screen.queryByTestId(`card-reference-${bag}`)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Loungefly,/ }));
    expect(screen.queryByTestId(`link-reference-${bag}`)).toBeNull();
    expect(screen.queryByTestId(`card-reference-${bag}`)).toBeNull();
    expect(screen.queryByTestId(`link-source-${bag}`)).toBeNull();
  });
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
    expect(screen.getByTestId('img-reference-sipper-2026-santa-mickey').getAttribute('src'))
      .toBe('/api/storage/public-objects/release-photos/santa-mickey-sipper-2026.jpg');
    expect(screen.getByTestId('text-price-sipper-2026-santa-mickey').textContent).toBe('$24.99');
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

  it('shows the Electrical Water Pageant mystery set under December pin New Releases', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T17:00:00Z'));
    render(<NewReleaseFeed buckets={[]} renderBucket={() => null} />);
    fireEvent.click(screen.getByRole('button', { name: /^Pins,/ }));
    const id = '2026-electrical-water-pageant-mystery-pin-set';
    expect(screen.getByTestId(`link-reference-${id}`).textContent).toBe('Electrical Water Pageant Mystery Pin Set');
    expect(screen.getByTestId(`text-availability-${id}`).textContent).toBe('Reported available December 8, 2026');
    expect(screen.getByTestId(`text-price-${id}`).textContent).toBe('$22.99');
    expect(screen.getByTestId(`img-reference-${id}`).getAttribute('src')).toContain('IMG_6846.jpg');
  });

  it('shows Mickey’s Ice Cream Truck in the December Ice Cream Buckets feed', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-08T17:00:00Z'));
    render(<NewReleaseFeed buckets={[]} renderBucket={() => null} />);
    fireEvent.click(screen.getByRole('button', { name: /^Ice Cream Buckets,/ }));
    const id = 'ice-cream-bucket-mickeys-ice-cream-truck';
    expect(screen.getByTestId(`link-reference-${id}`).textContent).toBe('Mickey’s Ice Cream Truck');
    expect(screen.getByTestId(`text-availability-${id}`).textContent).toBe('Reported available December 8, 2026');
    expect(screen.getByTestId(`text-price-${id}`).textContent).toBe('$18.99 with sundae');
    expect(screen.getByTestId(`link-source-${id}`).getAttribute('href')).toContain('/posts/mickeys-ice-cream-truck-is-now-available');
  });

  it('shows the owner-supplied 2027 Minnie ears in December without inventing a date or price', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-14T17:00:00Z'));
    const id = '2027-magic-kingdom-minnie-ears';
    const item = referenceCatalogItems.find(record => record.id === id);
    expect(item).toMatchObject({
      category: 'ears',
      name: '2027 Minnie Ears',
      year: 2027,
      resorts: ['Walt Disney World'],
      location: 'Magic Kingdom',
      releaseDate: null,
      releaseStatus: 'available',
      reportedOn: '2026-12-14',
      price: null,
      imageUrl: '',
      sourceUrl: 'https://www.instagram.com/p/Dgvk35akie4/',
    });
    expect(upcomingReferenceReleases().filter(record => record.id === id)).toHaveLength(1);
    render(<NewReleaseFeed buckets={[]} renderBucket={() => null} />);
    fireEvent.click(screen.getByRole('button', { name: /^Ears,/ }));
    expect(screen.getByTestId(`link-reference-${id}`).textContent).toBe('2027 Minnie Ears');
    expect(screen.getByTestId(`text-availability-${id}`).textContent).toBe('Reported available December 14, 2026');
    expect(screen.getByTestId(`text-price-${id}`).textContent).toBe('Not supplied by source');
    expect(screen.getByTestId(`link-source-${id}`).getAttribute('href')).toBe(item?.sourceUrl);
  });

  it('includes a dynamically published release in New Releases and the correct catalog category', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-09T17:00:00Z'));
    const item: DynamicReferenceCatalogItem = {
      id: 'auto-pins-test-123',
      category: 'pins',
      name: '2026 EPCOT Figment Holiday Pin',
      year: 2026,
      resorts: ['Walt Disney World'],
      location: 'EPCOT',
      releaseDate: '2026-12-15',
      releaseStatus: 'announced',
      reportedOn: '2026-12-09',
      price: '$19.99',
      notes: 'Official new release.',
      imageUrl: '',
      imageCredit: '',
      sourceUrl: 'https://disneyparksblog.com/official-pin',
      sourceTitle: 'Official announcement',
    };
    render(<NewReleaseFeed buckets={[]} referenceAdditions={[item]} renderBucket={() => null} />);
    fireEvent.click(screen.getByRole('button', { name: /^Pins,/ }));
    expect(screen.getByTestId('link-reference-auto-pins-test-123').textContent).toBe(item.name);
    expect(screen.getByTestId('text-availability-auto-pins-test-123').textContent).toBe('Expected release December 15, 2026');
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
    for (const [label, key] of [['Buckets', 'buckets'], ['Sippers', 'sippers'], ['Pins', 'pins'],
      ['Loungefly', 'loungefly'], ['Ears', 'ears'], ['Medallions', 'medallions'],
      ['Ice Cream Buckets', 'ice-cream-buckets']]) {
      const button = screen.getByRole('button', { name: new RegExp(`^${label},`) });
      fireEvent.click(button);
      expect(button.getAttribute('aria-pressed')).toBe('true');
      const expected = key === 'buckets' ? 1 : upcomingReferenceReleases()
        .filter(item => item.category === key).length;
      expect(document.querySelectorAll('.bucket-grid > div')).toHaveLength(expected);
      expect(screen.getByTestId(`count-releases-${key}`).textContent).toBe(String(expected));
      if (!expected) expect(screen.getByRole('status').textContent).toContain('No current-month or upcoming');
      expect(Boolean(screen.queryByText('Holiday Train'))).toBe(label === 'Buckets');
    }
    expect(screen.queryByRole('button', { name: /^All/ })).toBeNull();
  });
});

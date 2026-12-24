import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Bucket } from '@workspace/api-client-react';
import type { ReferenceCatalogItem } from '@/lib/referenceCatalog';

const mocks = vi.hoisted(() => ({
  items: [] as ReferenceCatalogItem[],
  additions: [] as ReferenceCatalogItem[],
  buckets: { data: [] as Bucket[] | undefined, isLoading: false, isError: false, refetch: vi.fn() },
}));
vi.mock('@workspace/api-client-react', () => ({
  useGetBuckets: () => mocks.buckets,
  useGetReferenceCatalogAdditions: () => ({ data: mocks.additions, isLoading: false, isError: false, refetch: vi.fn() }),
}));
vi.mock('./ReferenceItemActions', () => ({ ReferenceItemActions: () => null }));

vi.mock('@/lib/referenceCatalog', () => ({
  referenceCatalogAsOf: '2026-11-21',
  usThemeParkLocations: ['Universal Studios Florida', 'Universal Studios Hollywood', 'Dollywood Theme Park', 'SeaWorld Orlando'],
  get referenceCatalogItems() { return mocks.items; },
  referenceItemsFor: (c: string) => mocks.items.filter(i => i.category === c),
  referenceCatalogWithAdditions: (additions: ReferenceCatalogItem[] = []) => [...mocks.items, ...additions],
}));

vi.mock('wouter', () => ({
  Link: ({ href, children, className, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) =>
    <a href={href} className={className} {...props}>{children}</a>,
}));

import { CatalogChooser, CatalogCategoryPage } from './CatalogChooser';

const base: ReferenceCatalogItem = {
  id: 'a', category: 'pins', name: 'Test Lantern Pin', year: 2026, resorts: ['Resort One'], location: 'Shop A',
  releaseDate: '2026-03-04', reportedOn: '2026-03-05', price: '$19.99', notes: 'Glow detail', imageUrl: 'https://img.test/a.jpg',
  imageCredit: 'Test Photographer', sourceUrl: 'https://src.test/a', sourceTitle: 'Test Source A',
};
const second: ReferenceCatalogItem = {
  ...base, id: 'b', name: 'Test Comet Pin', resorts: ['Resort Two'], releaseDate: null, reportedOn: '2026-06-10',
  price: null, imageUrl: 'https://img.test/b.jpg', sourceUrl: 'https://src.test/b', sourceTitle: 'Test Source B', notes: '',
};

function bucketFixture(id: string, name: string, park: string): Bucket {
  return {
    id, name, year: 2026, releaseDate: null, destination: 'Walt Disney World', park, notes: '',
    characters: [], seasons: [], festivals: [], imageUrl: 'https://img.test/bucket.jpg',
    isNew: true, datePrecision: 'day', verification: null, owned: false, releases: [],
  } as unknown as Bucket;
}

const defaultBuckets = [bucketFixture('367', 'Mickey Train Light-Up Bucket', 'Magic Kingdom'), bucketFixture('368', 'Figment Sweater Bucket', 'EPCOT')];

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-11-01T17:00:00Z'));
  mocks.buckets.data = [...defaultBuckets];
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  mocks.items = [];
  mocks.additions = [];
  mocks.buckets.data = [...defaultBuckets];
  mocks.buckets.isLoading = false;
  mocks.buckets.isError = false;
});

describe('catalog chooser', () => {
  it('includes reported-available medallions in the category New releases filter without claiming a debut date', () => {
    mocks.items = [
      { ...base, id: 'old-medallion', category: 'medallions' },
      { ...base, id: 'new-medallion', category: 'medallions', releaseStatus: 'available', releaseDate: null, reportedOn: '2026-11-09' },
    ];
    render(<CatalogCategoryPage category="medallions" />);
    fireEvent.click(screen.getByRole('button', { name: 'New releases' }));
    expect(screen.queryByTestId('card-reference-old-medallion')).toBeNull();
    expect(screen.getByTestId('card-reference-new-medallion')).toBeTruthy();
    expect(screen.getByTestId('text-availability-new-medallion').textContent).toBe('Reported available November 9, 2026');
  });
  it('shows the live grouped bucket catalog count', () => {
    render(<CatalogChooser />);
    expect(screen.getByTestId('count-catalog-buckets').textContent).toBe('2');
    expect(screen.getByTestId('link-catalog-buckets').textContent).toContain('2 items');
  });
  it('shows counting while loading, not a false zero', () => {
    mocks.buckets.data = undefined;
    mocks.buckets.isLoading = true;
    render(<CatalogChooser />);
    expect(screen.getByTestId('count-catalog-buckets').textContent).toBe('…');
    expect(screen.getByTestId('link-catalog-buckets').textContent).toContain('counting');
  });
  it('offers retry when the bucket count fails', () => {
    mocks.buckets.data = undefined;
    mocks.buckets.isError = true;
    render(<CatalogChooser />);
    expect(screen.getByTestId('count-catalog-buckets').textContent).toBe('?');
    expect(screen.getByTestId('link-catalog-buckets').textContent).toContain('unavailable');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(mocks.buckets.refetch).toHaveBeenCalled();
  });
  it('includes upcoming sippers in the New releases filter and opens their detail page', () => {
    mocks.items = [
      { ...base, id: 'released-sipper', category: 'sippers' },
      { ...base, id: 'sipper-2026-stitch-christmas-tree', category: 'sippers',
        name: 'Stitch Christmas Tree Sipper', releaseStatus: 'announced', releaseDate: '2026-11-06' },
    ];
    render(<CatalogCategoryPage category="sippers" />);
    fireEvent.click(screen.getByRole('button', { name: 'New releases' }));
    expect(screen.queryByTestId('card-reference-released-sipper')).toBeNull();
    expect(screen.getByTestId('text-availability-sipper-2026-stitch-christmas-tree').textContent).toBe('Expected release November 6, 2026');
    expect(screen.getByTestId('link-reference-detail-sipper-2026-stitch-christmas-tree').getAttribute('href')).toBe('/catalog/sippers/sipper-2026-stitch-christmas-tree');
    expect(screen.getByTestId('text-reference-count').textContent).toBe('1 of 2 records');
  });

  it('labels announced pins with expected dates and filters new releases without hiding resort controls', () => {
    mocks.items = [base, { ...second, releaseStatus: 'announced', releaseDate: '2026-11-03' }];
    render(<CatalogCategoryPage category="pins" />);
    expect(screen.getByTestId('text-availability-b').textContent).toBe('Expected release November 3, 2026');
    fireEvent.click(screen.getByRole('button', { name: 'New releases' }));
    expect(screen.queryByTestId('card-reference-a')).toBeNull();
    expect(screen.getByTestId('card-reference-b')).toBeTruthy();
    expect(screen.getByTestId('text-reference-count').textContent).toBe('1 of 2 records');
    fireEvent.click(screen.getByRole('button', { name: 'New releases' }));
    expect(screen.getByTestId('card-reference-a')).toBeTruthy();
  });
  it('links the 2026 release-sheet archive and filters to individual 2026 pin records', () => {
    mocks.items = [base, { ...second, year: 2025 }];
    render(<CatalogCategoryPage category="pins" />);
    const archive = screen.getByTestId('link-2026-pin-release-sheets');
    expect(archive.getAttribute('href')).toBe('https://muse.ai/s/disney-pin-release-sheets-2026-xlxv6xdpxthvchr/LbX3NKjcyLnUtsL99r8XD9vRcmto5sKe_7cMEx35Fmg');
    expect(archive.getAttribute('target')).toBe('_blank');
    fireEvent.click(screen.getByRole('button', { name: 'Browse 2026 pins' }));
    expect(screen.getByTestId('card-reference-a')).toBeTruthy();
    expect(screen.queryByTestId('card-reference-b')).toBeNull();
    expect(screen.getByTestId('text-reference-count').textContent).toBe('1 of 2 records');
    fireEvent.click(screen.getByRole('button', { name: 'Show all pins' }));
    expect(screen.getByTestId('card-reference-b')).toBeTruthy();
  });
  it('offers all seven catalogs with the correct destinations', () => {
    render(<CatalogChooser />);
    expect(screen.getByRole('heading', { name: 'Choose a catalog' })).toBeTruthy();
    for (const [key, href, label] of [
      ['buckets', '/catalog/buckets', 'Buckets'], ['pins', '/catalog/pins', 'Pins'],
      ['sippers', '/catalog/sippers', 'Sippers'],
      ['loungefly', '/catalog/loungefly', 'Loungefly'], ['ears', '/catalog/ears', 'Ears'],
      ['medallions', '/catalog/medallions', 'Medallions'],
      ['ice-cream-buckets', '/catalog/ice-cream-buckets', 'Ice Cream Buckets'],
    ]) {
      const categoryCard = screen.getByTestId(`link-catalog-${key}`);
      expect(categoryCard.getAttribute('href')).toBe(href);
      expect(categoryCard.textContent).toContain(label);
      expect(categoryCard.className).toContain('cat-select-item');
      expect(categoryCard.className).not.toContain('cat-select-item active');
    }
  });

  it('places the unified search below the category menu on the chooser screen', () => {
    render(<CatalogChooser />);
    const heading = screen.getByRole('heading', { name: 'Choose a catalog' });
    const categories = screen.getByTestId('catalog-categories');
    const search = screen.getByTestId('input-unified-catalog-search');

    expect(heading.compareDocumentPosition(categories) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(categories.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('uses the newest bucket release photo and the first pictured reference item in catalog order', () => {
    const oldBucket = {
      ...bucketFixture('old', 'Older bucket', 'Park A'),
      year: 2025,
      releaseDate: '2025-10-12',
      imageUrl: 'https://img.test/older-bucket.jpg',
    };
    const latestPhotoRelease = {
      ...bucketFixture('history', 'Historical bucket design', 'Park B'),
      year: 2024,
      releaseDate: '2024-01-01',
      imageUrl: null,
      releases: [{
        id: 'release-2026',
        name: '2026 re-release',
        year: 2026,
        releaseDate: '2026-09-01',
        destination: 'Walt Disney World',
        park: 'Park B',
        datePrecision: 'day',
        notes: '',
        verification: null,
        characters: [],
        seasons: [],
        festivals: [],
        owned: false,
        imageUrl: 'https://img.test/newest-release.jpg',
      }],
    };
    const newestWithoutPhoto = {
      ...bucketFixture('no-photo', 'Newest without photo', 'Park C'),
      year: 2027,
      releaseDate: '2027-01-01',
      imageUrl: null,
    };
    mocks.buckets.data = [oldBucket, latestPhotoRelease, newestWithoutPhoto];
    mocks.items = [
      { ...base, id: 'pin-no-photo', imageUrl: '' },
      { ...base, id: 'pin-cover-first', imageUrl: 'https://img.test/pins-first.jpg' },
      { ...base, id: 'pin-cover-later', imageUrl: 'https://img.test/pins-later.jpg' },
      { ...base, id: 'sipper-cover', category: 'sippers', imageUrl: 'https://img.test/sipper.jpg' },
      { ...base, id: 'loungefly-cover', category: 'loungefly', imageUrl: 'https://img.test/loungefly.jpg' },
      { ...base, id: 'ears-cover', category: 'ears', imageUrl: 'https://img.test/ears.jpg' },
      { ...base, id: 'medallion-cover', category: 'medallions', imageUrl: 'https://img.test/medallion.jpg' },
      { ...base, id: 'ice-cream-cover', category: 'ice-cream-buckets', imageUrl: 'https://img.test/ice-cream.jpg' },
    ];
    render(<CatalogChooser />);

    expect(screen.getByTestId('mark-catalog-buckets').querySelector('img')?.getAttribute('src')).toBe('https://img.test/newest-release.jpg');
    expect(screen.getByTestId('mark-catalog-pins').querySelector('img')?.getAttribute('src')).toBe('https://img.test/pins-first.jpg');
    expect(screen.getByTestId('mark-catalog-sippers').querySelector('img')?.getAttribute('src')).toBe('https://img.test/sipper.jpg');
    expect(screen.getByTestId('mark-catalog-loungefly').querySelector('img')?.getAttribute('src')).toBe('https://img.test/loungefly.jpg');
    expect(screen.getByTestId('mark-catalog-ears').querySelector('img')?.getAttribute('src')).toBe('https://img.test/ears.jpg');
    expect(screen.getByTestId('mark-catalog-medallions').querySelector('img')?.getAttribute('src')).toBe('https://img.test/medallion.jpg');
    expect(screen.getByTestId('mark-catalog-ice-cream-buckets').querySelector('img')?.getAttribute('src')).toBe('https://img.test/ice-cream.jpg');
  });

  it('shows live category counts and coverage honesty', () => {
    mocks.items = [base, second];
    render(<CatalogChooser />);
    expect(screen.getByTestId('count-catalog-pins').textContent).toBe('2');
    expect(screen.getByTestId('link-catalog-pins').textContent).toContain('2 items');
    expect(screen.getByTestId('count-catalog-ears').textContent).toBe('0');
    expect(screen.getByTestId('link-catalog-ears').textContent).toContain('0 items');
    expect(screen.getByTestId('count-catalog-buckets').textContent).toBe('2');
    expect(screen.getByTestId('link-catalog-buckets').textContent).toContain('2 items');
    expect(screen.getByText(/not an exhaustive U.S. or worldwide inventory/)).toBeTruthy();
  });

  it('searches bucket and owner-approved reference additions together with category and park filters', () => {
    mocks.items = [];
    mocks.additions = [{
      ...base,
      id: 'approved-minnie-sipper',
      category: 'sippers',
      name: 'Minnie Balloon Sipper',
      resorts: ['Universal Studios Florida'],
      location: 'Universal Studios Florida',
    }];
    render(<CatalogChooser />);
    const search = screen.getByTestId('input-unified-catalog-search');
    fireEvent.change(search, { target: { value: 'Minnie Mouse' } });
    fireEvent.change(screen.getByTestId('select-catalog-search-category'), { target: { value: 'sippers' } });
    fireEvent.change(screen.getByTestId('select-catalog-search-park'), { target: { value: 'Universal Studios Florida' } });
    expect(screen.getByTestId('link-catalog-search-result-sippers:approved-minnie-sipper').getAttribute('href'))
      .toBe('/catalog/sippers/approved-minnie-sipper');
    expect(screen.queryByTestId('link-catalog-search-result-buckets:367')).toBeNull();
  });

  it('keeps separate reference catalogs honest when no verified entries exist', () => {
    render(<CatalogCategoryPage category="pins" />);
    expect(screen.getByRole('heading', { name: 'Pins' })).toBeTruthy();
    expect(screen.getByRole('group', { name: 'Choose a park brand' })).toBeTruthy();
    expect(screen.getByText(/No verified pins catalog entries have been added yet/)).toBeTruthy();
    expect(screen.getByText('No sample products are being shown.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'All catalogs' }).getAttribute('href')).toBe('/catalog');
  });

  it('filters a category by the selected park brand', () => {
    mocks.items = [
      { ...base, id: 'disney-pin', name: 'Disney Resort Pin', resorts: ['Walt Disney World'] },
      { ...base, id: 'universal-pin', name: 'Universal Pin', resorts: ['Universal Studios Florida'] },
      { ...base, id: 'seaworld-pin', name: 'SeaWorld Pin', resorts: ['SeaWorld Orlando'] },
      { ...base, id: 'dollywood-pin', name: 'Dollywood Pin', resorts: ['Dollywood Parks & Resorts'] },
    ];
    render(<CatalogCategoryPage category="pins" />);
    for (const label of ['All parks', 'Disney', 'Universal', 'Sea World', 'Dollywood']) {
      expect(screen.getByRole('button', { name: label })).toBeTruthy();
    }
    fireEvent.click(screen.getByRole('button', { name: 'Sea World' }));
    expect(screen.getByTestId('card-reference-seaworld-pin')).toBeTruthy();
    expect(screen.queryByTestId('card-reference-disney-pin')).toBeNull();
    expect(screen.queryByTestId('card-reference-universal-pin')).toBeNull();
    expect(screen.queryByTestId('card-reference-dollywood-pin')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'All parks' }));
    expect(screen.getAllByTestId(/card-reference-/)).toHaveLength(4);
  });

  it('keeps the unknown category fallback', () => {
    render(<CatalogCategoryPage category="mugs" />);
    expect(screen.getByRole('heading', { name: 'Catalog not found' })).toBeTruthy();
  });

  it('opens Sippers as a separate catalog with an honest empty state', () => {
    render(<CatalogCategoryPage category="sippers" />);
    expect(screen.getByRole('heading', { name: 'Sippers' })).toBeTruthy();
    expect(screen.getByText(/No verified sippers catalog entries have been added yet/)).toBeTruthy();
    expect(screen.queryByText('Catalog not found')).toBeNull();
  });

  it('shows sourced sippers and their count without mixing in other categories', () => {
    mocks.items = [base, { ...base, id: 'sipper-test', category: 'sippers', name: 'Verified Sipper' }];
    const view = render(<CatalogChooser />);
    expect(screen.getByTestId('count-catalog-sippers').textContent).toBe('1');
    expect(screen.getByTestId('link-catalog-sippers').textContent).toContain('1 item');
    view.unmount();
    render(<CatalogCategoryPage category="sippers" />);
    expect(screen.getByRole('heading', { name: 'Sippers' })).toBeTruthy();
    expect(screen.getByText('Verified Sipper')).toBeTruthy();
    expect(screen.queryByText(base.name)).toBeNull();
    expect(screen.getByTestId('img-reference-sipper-test').getAttribute('src')).toBe(base.imageUrl);
  });

  it('renders sourced records with honest dates, prices, credit and links', () => {
    mocks.items = [base, second, { ...base, id: 'c', category: 'ears', name: 'Other Ears' }];
    render(<CatalogCategoryPage category="pins" />);
    expect(screen.queryByText('Other Ears')).toBeNull();
    expect(screen.getByTestId('text-availability-a').textContent).toBe('Released March 4, 2026');
    expect(screen.getByTestId('text-availability-b').textContent).toBe('Reported available June 10, 2026');
    expect(screen.getByTestId('text-price-a').textContent).toBe('$19.99');
    expect(screen.getByTestId('text-price-b').textContent).toBe('Not supplied by source');
    expect(screen.getByTestId('link-source-a').getAttribute('href')).toBe('https://src.test/a');
    expect(screen.getAllByText('Photo: Test Photographer').length).toBe(2);
    expect(screen.getByText(/Researched as of November 21, 2026/)).toBeTruthy();
  });

  it('shows an explicit placeholder when an image fails, without substituting another item', () => {
    mocks.items = [base, second];
    render(<CatalogCategoryPage category="pins" />);
    fireEvent.error(screen.getByTestId('img-reference-a'));
    expect(screen.getByTestId('img-missing-a').textContent).toContain('Source photo could not load');
    expect(screen.getByTestId('img-reference-b').getAttribute('src')).toBe('https://img.test/b.jpg');
  });

  it('labels retailer observations honestly without inventing a release year or retail price', () => {
    mocks.items = [{ ...second, year: null, listingEvidence: true }];
    render(<CatalogCategoryPage category="pins" />);
    expect(screen.getByTestId('text-availability-b').textContent).toBe('Listed by source June 10, 2026');
    expect(screen.getByTestId('text-price-b').textContent).toBe('Not supplied by source');
    expect(document.querySelector('.ref-year')?.textContent).not.toContain('null');
    expect(document.querySelector('.ref-year')?.textContent).not.toContain('2026');
  });

  it('pin photo, name, and detail action all open the pin page', () => {
    mocks.items = [base];
    render(<CatalogCategoryPage category="pins" />);
    for (const key of ['photo-', '', 'detail-']) {
      expect(screen.getByTestId(`link-reference-${key}a`).getAttribute('href')).toBe('/catalog/pins/a');
    }
  });

  it('filters by text and park, with U.S. park choices available', () => {
    mocks.items = [base, second, { ...base, id: 'universal', name: 'Universal Park Pin', resorts: ['Universal Studios Florida'] }];
    render(<CatalogCategoryPage category="pins" />);
    fireEvent.change(screen.getByTestId('input-reference-search'), { target: { value: 'comet' } });
    expect(screen.queryByTestId('card-reference-a')).toBeNull();
    expect(screen.getByTestId('card-reference-b')).toBeTruthy();
    fireEvent.change(screen.getByTestId('input-reference-search'), { target: { value: '' } });
    fireEvent.click(screen.getByTestId('button-resort-Universal Studios Florida'));
    expect(screen.getByTestId('card-reference-universal')).toBeTruthy();
    expect(screen.queryByTestId('card-reference-a')).toBeNull();
    fireEvent.click(screen.getByTestId('button-resort-Resort One'));
    expect(screen.getByTestId('card-reference-a')).toBeTruthy();
    expect(screen.queryByTestId('card-reference-b')).toBeNull();
    expect(screen.queryByTestId('card-reference-universal')).toBeNull();
    expect(screen.getByTestId('text-reference-count').textContent).toBe('1 of 3 records');
    fireEvent.change(screen.getByTestId('input-reference-search'), { target: { value: 'comet' } });
    fireEvent.click(screen.getByTestId('button-reset-reference'));
    expect(screen.getAllByTestId(/card-reference-/).length).toBe(3);
  });
});

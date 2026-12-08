it('shows an honest unavailable Buy now option for the returning truck until an approved sale exists', () => {
  mocks.listings.mockReturnValue({ data: [], isLoading: false, isError: false });
  const view = render(<CatalogMarketplaceProvider memberId="buyer"><CatalogBuyNow category="bucket" itemId="310" name="Holiday Christmas Tree Truck" showUnavailable /></CatalogMarketplaceProvider>);
  expect((screen.getByRole('button', { name: 'Buy now unavailable — Holiday Christmas Tree Truck' }) as HTMLButtonElement).disabled).toBe(true);
  expect(screen.getByText('No marketplace listing available yet.')).toBeTruthy();
  view.unmount();
  mocks.listings.mockReturnValue({ data: [{
    id: 900, bucketId: '310', productCategory: 'bucket', memberId: 'seller', type: 'sale',
    status: 'listed', reviewStatus: 'approved', price: 55, quantityAvailable: 1,
  }], isLoading: false, isError: false });
  render(<CatalogMarketplaceProvider memberId="buyer"><CatalogBuyNow category="bucket" itemId="310" name="Holiday Christmas Tree Truck" showUnavailable /></CatalogMarketplaceProvider>);
  expect(screen.getByRole('link', { name: 'Buy now — Holiday Christmas Tree Truck' }).getAttribute('href')).toBe('/listings/900');
  expect(screen.queryByText('No marketplace listing available yet.')).toBeNull();
});
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Listing } from '@workspace/api-client-react';
import { CatalogBuyNow, CatalogMarketplaceProvider, catalogSaleLinks } from './CatalogBuyNow';
import { NewReleaseFeed } from './NewReleaseFeed';
import { ReferenceCard } from './CatalogChooser';
import { referenceCatalogItems } from '@/lib/referenceCatalog';

const mocks = vi.hoisted(() => ({ listings: vi.fn() }));
vi.mock('@workspace/api-client-react', () => ({
  useGetListings: (...args: unknown[]) => mocks.listings(...args),
  getGetListingsQueryKey: () => ['/listings'],
}));
vi.mock('./ReferenceItemActions', () => ({ ReferenceItemActions: () => null }));
vi.mock('./ReferenceWishlist', () => ({
  useReferenceWishlist: () => ({ entries: [], isLoading: false }),
}));

const sale = (changes: Partial<Listing> = {}) => ({
  id: '1', bucketId: 'bucket-1', bucketName: 'A shared display name',
  memberId: 'seller', productCategory: 'bucket', referenceItemId: null,
  type: 'sale', reviewStatus: 'approved', status: 'listed', price: 40, quantityAvailable: 1,
  ...changes,
}) as Listing;
const wrap = (children: React.ReactNode, memberId: string | undefined = 'buyer') =>
  <CatalogMarketplaceProvider memberId={memberId}>{children}</CatalogMarketplaceProvider>;

beforeEach(() => {
  mocks.listings.mockReset();
  mocks.listings.mockReturnValue({ data: [sale()], isError: false });
});
afterEach(() => { cleanup(); vi.useRealTimers(); });

describe('catalog marketplace purchase links', () => {
  it('uses an available listing detail URL rather than starting checkout', () => {
    render(wrap(<CatalogBuyNow category="bucket" itemId="bucket-1" name="Test bucket"/>));
    expect(screen.getByRole('link', { name: 'Buy now — Test bucket' }).getAttribute('href')).toBe('/listings/1');
    const options = mocks.listings.mock.calls[0][0].query;
    expect(options.enabled).toBe(true);
    expect(options.refetchInterval).toBe(30000);
    expect(options.refetchOnWindowFocus).toBe('always');
  });
  it('never shows pending, rejected, sold, withdrawn, trade-only, zero-stock, unpriced or self listings', () => {
    const invalid: Partial<Listing>[] = [
      {reviewStatus:'pending'}, {reviewStatus:'rejected'}, {reviewStatus:undefined},
      {status:'sold'}, {status:'withdrawn'}, {type:'trade'},
      {quantityAvailable:0}, {quantityAvailable:undefined}, {price:0}, {price:NaN}, {memberId:'buyer'},
    ];
    for (const changes of invalid) expect(catalogSaleLinks([sale(changes)], 'buyer').size).toBe(0);
    expect(catalogSaleLinks([sale({type:'both'})], 'buyer').size).toBe(1);
  });
  it('matches stable IDs and categories, not names or unlinked non-bucket titles', () => {
    const links=catalogSaleLinks([
      sale(), sale({id:'2',bucketId:'different-design'}),
      sale({id:'3',productCategory:'pin',referenceItemId:null}),
      sale({id:'4',productCategory:'pin',referenceItemId:'ref-1'}),
      sale({id:'5',productCategory:'medallion',referenceItemId:'ref-1'}),
    ],'buyer');
    expect(links.get('bucket:bucket-1')).toBe('1');
    expect(links.get('bucket:different-design')).toBe('2');
    expect(links.get('pin:ref-1')).toBe('4');
    expect(links.get('medallion:ref-1')).toBe('5');
    expect(links.size).toBe(4);
  });
  it('chooses the lowest-priced available seller deterministically, without merging listings', () => {
    const rows=[sale({id:'20',price:50}),sale({id:'9',price:30}),sale({id:'2',price:30}),sale({id:'1',price:1,memberId:'buyer'})];
    expect(catalogSaleLinks(rows,'buyer').get('bucket:bucket-1')).toBe('2');
    expect(rows).toHaveLength(4);
    expect(rows.map(row=>row.id)).toEqual(['20','9','2','1']);
  });
  it('supports all non-bucket catalog categories', () => {
    const categories = [
      ['sippers','sipper'],['pins','pin'],['loungefly','loungefly'],['medallions','medallion'],['ears','ears'],['ice-cream-buckets','ice-cream-bucket'],
    ] as const;
    mocks.listings.mockReturnValue({data:categories.map(([category,productCategory], i)=>sale({
      id:String(i+10),productCategory,referenceItemId:category,
    })),isError:false});
    render(wrap(<>{categories.map(([category])=><CatalogBuyNow key={category} category={category} itemId={category} name={category}/>)}</>));
    expect(screen.getAllByRole('link')).toHaveLength(6);
    categories.forEach(([category],i)=>expect(screen.getByRole('link',{name:`Buy now — ${category}`}).getAttribute('href')).toBe(`/listings/${i+10}`));
  });
  it('hides stale buttons after stock disappears, errors, or sign-out and disables signed-out lookup', () => {
    const button=<CatalogBuyNow category="bucket" itemId="bucket-1" name="Test bucket"/>;
    const view=render(wrap(button));
    expect(screen.getByRole('link')).toBeTruthy();
    mocks.listings.mockReturnValue({data:[sale({quantityAvailable:0})],isError:false});
    view.rerender(wrap(button));
    expect(screen.queryByRole('link')).toBeNull();
    mocks.listings.mockReturnValue({data:[sale()],isError:true});
    view.rerender(wrap(button));
    expect(screen.queryByRole('link')).toBeNull();
    mocks.listings.mockReturnValue({data:[sale()],isError:false});
    view.rerender(<CatalogMarketplaceProvider>{button}</CatalogMarketplaceProvider>);
    expect(screen.queryByRole('link')).toBeNull();
    expect(mocks.listings.mock.calls.at(-1)![0].query.enabled).toBe(false);
  });
  it('routes new-release cards to prepaid owner pricing instead of a marketplace seller', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-11T17:00:00Z'));
    const item=referenceCatalogItems.find(item=>item.id==='2026-medallions-dlr-pirates-stitch')!;
    mocks.listings.mockReturnValue({data:[sale({id:'77',productCategory:'medallion',referenceItemId:item.id})],isError:false});
    const view=render(wrap(<ReferenceCard item={item} index={0}/>));
    expect(screen.getByRole('link',{name:`Buy now, ${item.name}, awaiting owner pricing`}).getAttribute('href')).toBe(`/release-requests?category=medallions&item=${item.id}`);
    view.unmount();
    mocks.listings.mockClear();
    render(wrap(<NewReleaseFeed buckets={[]} renderBucket={()=>null}/>));
    fireEvent.click(screen.getByRole('button',{name:/^Medallions,/}));
    expect(screen.getByRole('link',{name:`Buy now, ${item.name}, awaiting owner pricing`}).getAttribute('href')).toBe(`/release-requests?category=medallions&item=${item.id}`);
    expect(mocks.listings).toHaveBeenCalledTimes(1);
  });
});

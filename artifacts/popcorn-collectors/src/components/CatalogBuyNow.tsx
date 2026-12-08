import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { Link } from 'wouter';
import { ShoppingBag } from 'lucide-react';
import { getGetListingsQueryKey, useGetListings, type Listing } from '@workspace/api-client-react';
import type { ReferenceCategory } from '@/lib/referenceCatalog';
import './catalog-buy-now.css';

type Category = 'bucket' | ReferenceCategory;
const listingCategories: Record<Category, string> = {
  bucket: 'bucket', sippers: 'sipper', pins: 'pin', loungefly: 'loungefly', ears: 'ears', medallions: 'medallion', 'ice-cream-buckets': 'ice-cream-bucket',
};
const Availability = createContext<ReadonlyMap<string, string>>(new Map());

/** Exact catalog identity only. Names aren't safe identifiers across releases. */
export function catalogSaleLinks(listings: Listing[], memberId: string) {
  const links = new Map<string, string>();
  const eligible = listings.filter(listing =>
    listing.reviewStatus === 'approved' && listing.status === 'listed' &&
    (listing.type === 'sale' || listing.type === 'both') &&
    listing.memberId !== memberId && (listing.quantityAvailable ?? 0) > 0 &&
    Number.isFinite(listing.price) && listing.price > 0,
  ).sort((a, b) => a.price - b.price || String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
  for (const listing of eligible) {
    const category = listing.productCategory ?? 'bucket';
    const id = category === 'bucket' ? listing.bucketId : listing.referenceItemId;
    if (!id) continue;
    const key = `${category}:${id}`;
    // Choose the lowest-priced eligible listing, retaining separate seller
    // records and the normal listing/checkout journey.
    if (!links.has(key)) links.set(key, String(listing.id));
  }
  return links;
}

/** One shared lookup for every card, not a separate request per catalog item.
 * SessionQueries replaces and clears the query client when the identity changes. */
export function CatalogMarketplaceProvider({ memberId, children }: { memberId?: string; children: ReactNode }) {
  const listings = useGetListings({ query: {
    queryKey: getGetListingsQueryKey(), enabled: Boolean(memberId), retry: false,
    staleTime: 15_000, refetchInterval: 30_000, refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
  } });
  const links = useMemo(() => memberId && !listings.isError && listings.data
    ? catalogSaleLinks(listings.data, memberId) : new Map<string, string>(),
  [memberId, listings.data, listings.isError]);
  return <Availability.Provider value={links}>{children}</Availability.Provider>;
}

export function CatalogBuyNow({ category, itemId, name, showUnavailable = false }: { category: Category; itemId: string; name: string; showUnavailable?: boolean }) {
  const listingId = useContext(Availability).get(`${listingCategories[category]}:${itemId}`);
  if (!listingId) return showUnavailable ? <div>
    <button type="button" className="button-gold catalog-buy-now" disabled aria-label={`Buy now unavailable — ${name}`}>
      <ShoppingBag size={16} aria-hidden="true"/>Buy now
    </button>
    <p className="bucket-meta">No marketplace listing available yet.</p>
  </div> : null;
  return <Link href={`/listings/${encodeURIComponent(listingId)}`} className="button-gold catalog-buy-now"
    aria-label={`Buy now — ${name}`} data-testid={`buy-now-${category}-${itemId}`}>
    <ShoppingBag size={16} aria-hidden="true"/>Buy now
  </Link>;
}

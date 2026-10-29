import { getGetListingsQueryKey, useGetListings } from '@workspace/api-client-react';
import type { Listing } from '@workspace/api-client-react';

export function availableSaleCount(listings: Listing[]) {
  return listings.filter(listing =>
    (listing.type === 'sale' || listing.type === 'both') &&
    (listing.status ?? 'listed') === 'listed' &&
    listing.reviewStatus === 'approved',
  ).length;
}

export function MarketplaceCountBadge({ enabled }: { enabled: boolean }) {
  const { data, isError } = useGetListings({ query: {
    queryKey: getGetListingsQueryKey(), enabled, retry: false,
    refetchInterval: query => query.state.status === 'error' ? false : 30_000,
    refetchIntervalInBackground: false,
  } });
  // Do not present a failed/loading request as an empty marketplace.
  if (!enabled || isError || !data) return null;
  const count = availableSaleCount(data);
  return <span className="nav-count" data-testid="badge-marketplace-count"
    aria-label={`${count} ${count === 1 ? 'bucket' : 'buckets'} listed for sale`}>{count}</span>;
}

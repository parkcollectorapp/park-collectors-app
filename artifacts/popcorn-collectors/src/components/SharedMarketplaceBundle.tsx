import { lazy, Suspense, useState } from 'react';
import { getGetMarketplaceBundleLinkQueryKey, useGetMarketplaceBundleLink, type Listing } from '@workspace/api-client-react';
import { marketplacePhotoUrl } from '@/lib/marketplacePhotoUrl';
import { centsLabel } from '@/lib/marketplaceMoney';
import { listingTitle, stockOf, BUNDLE_MAX, BUNDLE_MIN, validBundle } from '@/lib/marketplaceBundle';
import { isApproved } from '@/lib/listingReview';
import './marketplace-bundle.css';

const MarketplaceCheckout = lazy(() => import('./MarketplaceCheckout').then(module => ({ default: module.MarketplaceCheckout })));

export function parseSharedBundleIds(value: string | null): number[] | null {
  if (!value) return null;
  const parts = value.split(',');
  if (parts.length < BUNDLE_MIN || parts.length > BUNDLE_MAX || parts.some(part => !/^[1-9]\d*$/.test(part))) return null;
  const ids = parts.map(Number);
  if (ids.some(id => !Number.isSafeInteger(id)) || new Set(ids).size !== ids.length) return null;
  return ids;
}

export function parseSharedBundleToken(value: string | null): string | null {
  if (!value || value.length > 5000 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(value)) return null;
  return value;
}

export function SharedMarketplaceBundle({ listings, ids, token, guest, meId }: {
  listings: Listing[];
  ids?: number[];
  token?: string;
  guest: boolean;
  meId?: string;
}) {
  const [checkout, setCheckout] = useState(false);
  const link = useGetMarketplaceBundleLink(
    { token: token ?? '' },
    { query: { queryKey: getGetMarketplaceBundleLinkQueryKey({ token: token ?? '' }), enabled: Boolean(token), retry: false, refetchOnMount: 'always' } },
  );
  const linkItems = token ? link.data?.items : undefined;
  const selectedIds = token ? (linkItems ?? []).map(item => item.listingId) : ids ?? [];
  const prices = new Map(linkItems?.map(item => [item.listingId, item.priceCents]));
  const selected = selectedIds.map(id => {
    const item = listings.find(listing => Number(listing.id) === id);
    const priceCents = prices.get(id);
    return item && priceCents ? { ...item, price: priceCents / 100 } : item;
  }).filter((item): item is Listing => Boolean(item));
  const unavailable = token
    ? link.isError || Boolean(link.data && selected.length !== selectedIds.length)
    : selected.length !== selectedIds.length;
  const mixedOwners = selected.some(item => item.memberId) &&
    new Set(selected.map(item => item.memberId)).size !== 1;
  const mixedZip = selected.some(item => item.sellerZip !== selected[0]?.sellerZip);
  const invalid = unavailable || selected.some(item =>
    (item.status ?? 'listed') !== 'listed' || !isApproved(item) ||
    !['sale', 'both'].includes(item.type) || stockOf(item) < 1 || item.bundleEligible === false) ||
    mixedOwners || mixedZip || !validBundle(selected);
  const totalCents = selected.reduce((sum, item) => sum + Math.round(Number(item.price) * 100), 0);
  const isOwn = Boolean(meId && selected.some(item => item.memberId === meId));

  return <section className="bundle-panel surface" data-testid="section-shared-marketplace-bundle">
    <div className="bundle-head">
      <div>
        <div className="eyebrow">MARKETPLACE BUNDLE · {token ? BUNDLE_MIN + '–' + BUNDLE_MAX : selectedIds.length} ITEMS</div>
        <h2 className="story">A seller shared these items with you</h2>
        <p className="intro-copy">Review the listings together and calculate shipping for one package.</p>
      </div>
    </div>
    {token && link.isLoading
      ? <p role="status">Checking the seller’s bundle prices and item availability…</p>
      : invalid
        ? <p className="form-error" role="alert" data-testid="status-shared-bundle-unavailable">This bundle is no longer available as shared. One or more listings may have sold or changed. Ask the seller for a new link.</p>
        : <>
          <ul className="checkout-lines" data-testid="list-shared-bundle-items">{selected.map(item => <li key={item.id} className="checkout-line">
            {item.photoUrls?.[0]
              ? <img src={marketplacePhotoUrl(item.photoUrls[0], 'thumbnail')} alt="" className="checkout-thumb" loading="lazy" decoding="async" />
              : <span className="checkout-thumb" aria-hidden="true" />}
            <div className="checkout-line-main"><strong>{listingTitle(item)}</strong><small>{centsLabel(Math.round(Number(item.price) * 100))} · {stockOf(item)} available</small></div>
          </li>)}</ul>
          <div className="money-row"><span>Bundle item total</span><strong data-testid="text-shared-bundle-total">{centsLabel(totalCents)}</strong></div>
          <p className="order-meta">{token
            ? 'The seller’s item-by-item prices are set for this bundle link. They remain valid while the listings are unchanged and available.'
            : 'This older bundle link uses current listing prices.'} Items are not reserved. Shipping is calculated after you enter a delivery ZIP.</p>
          {isOwn
            ? <p className="order-meta">You can’t purchase your own listings.</p>
            : <button type="button" className="button-gold" onClick={() => setCheckout(true)} data-testid="button-checkout-shared-bundle">Calculate shipping &amp; buy bundle</button>}
        </>}
    {checkout && !invalid && !isOwn && <Suspense fallback={<p role="status">Preparing secure checkout…</p>}>
      <MarketplaceCheckout listing={selected[0]} bundleListings={selected} bundleToken={token} guest={guest} meId={meId} marketplaceListings={listings} close={() => setCheckout(false)} />
    </Suspense>}
  </section>;
}

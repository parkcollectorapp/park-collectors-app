import { lazy, Suspense, useState } from 'react';
import type { Listing } from '@workspace/api-client-react';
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

export function SharedMarketplaceBundle({ listings, ids, guest, meId }: { listings: Listing[]; ids: number[]; guest: boolean; meId?: string }) {
  const [checkout, setCheckout] = useState(false);
  const selected = ids.map(id => listings.find(item => Number(item.id) === id)).filter((item): item is Listing => Boolean(item));
  const unavailable = selected.length !== ids.length || selected.some(item =>
    (item.status ?? 'listed') !== 'listed' || !isApproved(item) ||
    !['sale', 'both'].includes(item.type) || stockOf(item) < 1 || item.bundleEligible === false);
  const mixedOwners = selected.some(item => item.memberId) &&
    new Set(selected.map(item => item.memberId)).size !== 1;
  const mixedZip = selected.some(item => item.sellerZip !== selected[0]?.sellerZip);
  const invalid = unavailable || mixedOwners || mixedZip || !validBundle(selected);
  const totalCents = selected.reduce((sum, item) => sum + Math.round(Number(item.price) * 100), 0);
  const isOwn = Boolean(meId && selected.some(item => item.memberId === meId));

  return <section className="bundle-panel surface" data-testid="section-shared-marketplace-bundle">
    <div className="bundle-head">
      <div>
        <div className="eyebrow">MARKETPLACE BUNDLE · {ids.length} ITEMS</div>
        <h2 className="story">A seller shared these items with you</h2>
        <p className="intro-copy">Review the listings together and calculate shipping for one package.</p>
      </div>
    </div>
    {invalid
      ? <p className="form-error" role="alert" data-testid="status-shared-bundle-unavailable">This bundle is no longer available as shared. One or more listings may have sold, changed, or come from a different seller.</p>
      : <>
        <ul className="checkout-lines" data-testid="list-shared-bundle-items">{selected.map(item => <li key={item.id} className="checkout-line">
          {item.photoUrls?.[0]
            ? <img src={marketplacePhotoUrl(item.photoUrls[0], 'thumbnail')} alt="" className="checkout-thumb" loading="lazy" decoding="async" />
            : <span className="checkout-thumb" aria-hidden="true" />}
          <div className="checkout-line-main"><strong>{listingTitle(item)}</strong><small>{centsLabel(Math.round(Number(item.price) * 100))} · {stockOf(item)} available</small></div>
        </li>)}</ul>
        <div className="money-row"><span>Current item total</span><strong data-testid="text-shared-bundle-total">{centsLabel(totalCents)}</strong></div>
        <p className="order-meta">Items are not reserved by this link. Checkout confirms current availability and prices; shipping is added after the buyer enters a delivery ZIP.</p>
        {isOwn
          ? <p className="order-meta">You can’t purchase your own listings.</p>
          : <button type="button" className="button-gold" onClick={() => setCheckout(true)} data-testid="button-checkout-shared-bundle">Calculate shipping &amp; buy bundle</button>}
      </>}
    {checkout && !invalid && !isOwn && <Suspense fallback={<p role="status">Preparing secure checkout…</p>}>
      <MarketplaceCheckout listing={selected[0]} bundleListings={selected} guest={guest} meId={meId} marketplaceListings={listings} close={() => setCheckout(false)} />
    </Suspense>}
  </section>;
}

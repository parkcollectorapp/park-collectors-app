import { lazy, Suspense, useState } from 'react';
import type { Listing } from '@workspace/api-client-react';
import { Package, X } from 'lucide-react';
import { centsLabel } from '@/lib/marketplaceMoney';
import { BUNDLE_MAX, BUNDLE_MIN, groupBySeller, listingTitle, stockOf, toggleBundle, validBundle } from '@/lib/marketplaceBundle';
import { MakeBundleOfferButton } from './MarketplaceOffers';
import './marketplace-bundle.css';

const cents = (price: number) => Math.round(price * 100);
const MarketplaceCheckout = lazy(() => import('./MarketplaceCheckout').then(module => ({ default: module.MarketplaceCheckout })));

export function MarketplaceBundle({ listings, meId, guest = false }: { listings: Listing[]; meId?: string; guest?: boolean }) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Listing[]>([]);
  const [checkout, setCheckout] = useState(false);
  const groups = groupBySeller(listings, meId);
  if (!meId || !groups.length) return null;
  const sellerId = selected[0]?.memberId;
  const listedTotal = selected.reduce((sum, l) => sum + cents(l.price), 0);
  return <section className="bundle-panel surface" data-testid="section-bundle">
    <div className="bundle-head">
      <div><div className="eyebrow"><Package size={14} /> ONE SELLER, ONE PACKAGE</div><h2 className="story">Bundle a seller's pieces</h2>
        <p className="intro-copy">Choose {BUNDLE_MIN} to {BUNDLE_MAX} pieces from the same seller and check out once, shipped together to one address with one tracking number.</p></div>
      <button type="button" className="button-quiet" onClick={() => setOpen(!open)} data-testid="button-toggle-bundle">{open ? 'Hide bundle builder' : 'Build a bundle'}</button>
    </div>
    {open && <div className="bundle-body">
      <div className="bundle-sellers">{groups.map(g => <fieldset key={g.sellerId} className={`bundle-seller ${sellerId && sellerId !== g.sellerId ? 'bundle-seller-dim' : ''}`} data-testid={`group-bundle-seller-${g.sellerId}`}>
        <legend>{g.sellerName} <span>{g.listings.length} available</span></legend>
        {g.listings.map(l => { const on = selected.some(s => s.id === l.id); return <label key={l.id} className={`bundle-option ${on ? 'bundle-option-on' : ''}`}>
          <input type="checkbox" checked={on} onChange={() => setSelected(s => toggleBundle(s, l))} data-testid={`checkbox-bundle-${l.id}`} />
          <span className="bundle-option-title">{listingTitle(l)}{l.saleUnit === 'set' && <small> · set of {l.itemCount}</small>}{stockOf(l) > 1 && <small> · {stockOf(l)} in stock</small>}</span>
          <strong>{centsLabel(cents(l.price))}</strong>
        </label>; })}
      </fieldset>)}</div>
      <aside className="bundle-review" aria-live="polite" data-testid="bundle-review">
        <div className="eyebrow">YOUR BUNDLE</div>
        {selected.length === 0 ? <p className="bundle-empty">Tick pieces from one seller. Picking from another seller starts a fresh bundle.</p> : <>
          <p className="bundle-seller-name">From <strong>{selected[0].memberName}</strong></p>
          <ul>{selected.map(l => <li key={l.id} data-testid={`row-bundle-${l.id}`}><span>{listingTitle(l)}</span><strong>{centsLabel(cents(l.price))}</strong>
            <button type="button" className="icon-only" aria-label={`Remove ${listingTitle(l)}`} onClick={() => setSelected(s => s.filter(x => x.id !== l.id))} data-testid={`button-remove-bundle-${l.id}`}><X size={14} /></button></li>)}</ul>
          <div className="money-row"><span>Listed prices ({selected.length})</span><strong data-testid="text-bundle-listed">{centsLabel(listedTotal)}</strong></div>
          <p className="order-meta">Accepted offers may adjust prices. Your final item total and combined shipping come from the checkout quote.</p>
          <MakeBundleOfferButton listings={selected} />
          <button type="button" className="text-button" onClick={() => setSelected([])} data-testid="button-clear-bundle">Clear bundle</button>
        </>}
        <button type="button" className="button-gold" disabled={!validBundle(selected)} onClick={() => setCheckout(true)} data-testid="button-bundle-checkout">
          {selected.length < BUNDLE_MIN ? `Pick ${BUNDLE_MIN - selected.length} more` : `Calculate shipping for ${selected.length} pieces`}
        </button>
      </aside>
    </div>}
    {checkout && validBundle(selected) && <Suspense fallback={<p role="status">Preparing secure checkout…</p>}><MarketplaceCheckout listing={selected[0]} bundleListings={selected} close={() => setCheckout(false)} guest={guest} marketplaceListings={listings} /></Suspense>}
  </section>;
}

import { useMemo, useState } from 'react';
import type { Listing } from '@workspace/api-client-react';
import { Link2, Package, Share2 } from 'lucide-react';
import { centsLabel } from '@/lib/marketplaceMoney';
import { BUNDLE_MAX, BUNDLE_MIN, bundleIds, listingTitle, stockOf } from '@/lib/marketplaceBundle';
import { isApproved } from '@/lib/listingReview';
import { marketplaceBundleShareUrl } from './ShareListingButton';
import './marketplace-bundle.css';

function canShareBundle(listing: Listing, memberId: string) {
  return listing.memberId === memberId &&
    (listing.type === 'sale' || listing.type === 'both') &&
    (listing.status ?? 'listed') === 'listed' &&
    isApproved(listing) && stockOf(listing) > 0 &&
    listing.bundleEligible !== false && Boolean(listing.sellerZip?.trim());
}

export function MarketplaceBundleShare({ listings, meId }: { listings: Listing[]; meId?: string }) {
  const [selected, setSelected] = useState<Listing[]>([]);
  const [notice, setNotice] = useState('');
  const [manual, setManual] = useState(false);
  const groups = useMemo(() => {
    if (!meId) return [];
    const byZip = new Map<string, Listing[]>();
    for (const listing of listings) {
      if (!canShareBundle(listing, meId)) continue;
      const zip = listing.sellerZip!.trim();
      byZip.set(zip, [...(byZip.get(zip) ?? []), listing]);
    }
    return [...byZip.entries()]
      .filter(([, items]) => items.length >= BUNDLE_MIN)
      .map(([zip, items]) => ({ zip, listings: items }));
  }, [listings, meId]);

  if (!meId || !groups.length) return null;

  const selectedIds = new Set(selected.map(item => item.id));
  const totalCents = selected.reduce((sum, item) => sum + Math.round(Number(item.price) * 100), 0);
  const isValid = selected.length >= BUNDLE_MIN && selected.length <= BUNDLE_MAX;
  const shareUrl = isValid ? marketplaceBundleShareUrl(bundleIds(selected)) : '';
  const toggle = (listing: Listing) => {
    setNotice('');
    setManual(false);
    setSelected(current => {
      if (current.some(item => item.id === listing.id)) return current.filter(item => item.id !== listing.id);
      if (current[0] && current[0].sellerZip !== listing.sellerZip) return [listing];
      if (current.length >= BUNDLE_MAX) return current;
      return [...current, listing];
    });
  };
  const share = async () => {
    if (!shareUrl) return;
    setNotice('');
    setManual(false);
    const nativeShare = (navigator as unknown as { share?: Navigator['share'] }).share;
    if (typeof nativeShare === 'function') {
      try {
        await nativeShare.call(navigator, {
          title: 'Marketplace bundle',
          text: `A bundle of ${selected.length} marketplace listings`,
          url: shareUrl,
        });
        setNotice('Bundle link is ready to share.');
        return;
      } catch (error) {
        if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setNotice('Bundle link copied. Send it to your buyer.');
    } catch {
      setManual(true);
      setNotice('Copy this bundle link and send it to your buyer.');
    }
  };

  return <section className="bundle-panel surface" data-testid="section-seller-bundle-link">
    <div className="bundle-head">
      <div>
        <div className="eyebrow"><Package size={14} /> SELLER BUNDLE LINK</div>
        <h2 className="story">Share a bundle with a buyer</h2>
        <p className="intro-copy">Choose 2–{BUNDLE_MAX} approved items from the same ship-from ZIP, then share one link to their combined checkout.</p>
      </div>
    </div>
    <div className="bundle-body">
      <div className="bundle-sellers">
        {groups.map(group => <fieldset key={group.zip} className="bundle-seller">
          <legend>Ships from ZIP {group.zip} <span>{group.listings.length} available</span></legend>
          {group.listings.map(listing => <label key={listing.id} className={`bundle-option ${selectedIds.has(listing.id) ? 'bundle-option-on' : ''}`}>
            <input type="checkbox" checked={selectedIds.has(listing.id)} onChange={() => toggle(listing)} data-testid={`checkbox-seller-bundle-${listing.id}`} />
            <span className="bundle-option-title">{listingTitle(listing)}{stockOf(listing) > 1 && <small> · {stockOf(listing)} available</small>}</span>
            <strong>{centsLabel(Math.round(Number(listing.price) * 100))}</strong>
          </label>)}
        </fieldset>)}
      </div>
      <aside className="bundle-review" aria-live="polite">
        <div className="eyebrow">BUNDLE SUMMARY</div>
        {selected.length
          ? <ul>{selected.map(item => <li key={item.id}><span>{listingTitle(item)}</span><strong>{centsLabel(Math.round(Number(item.price) * 100))}</strong></li>)}</ul>
          : <p className="bundle-empty">Select at least two of your available listings.</p>}
        {selected.length > 0 && <div className="money-row"><span>Current item total</span><strong>{centsLabel(totalCents)}</strong></div>}
        <p className="order-meta">The link does not reserve items or lock prices. Anyone with it can check out while the listings remain available; shipping is calculated for the buyer.</p>
        <button type="button" className="button-gold" disabled={!isValid} onClick={() => void share()} data-testid="button-share-marketplace-bundle">
          {typeof (navigator as unknown as { share?: unknown }).share === 'function' ? <Share2 size={15} /> : <Link2 size={15} />}
          {isValid ? 'Create & share bundle link' : `Select ${Math.max(0, BUNDLE_MIN - selected.length)} more`}
        </button>
        {notice && <p role="status" data-testid="text-bundle-share-notice">{notice}</p>}
        {manual && <label>Bundle link<input className="input-night" readOnly value={shareUrl} onFocus={event => event.currentTarget.select()} data-testid="input-bundle-share-url" /></label>}
        {selected.length > 0 && <button type="button" className="text-button" onClick={() => { setSelected([]); setNotice(''); setManual(false); }} data-testid="button-clear-seller-bundle">Clear selection</button>}
      </aside>
    </div>
  </section>;
}

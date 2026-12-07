import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetMyMarketplaceBundleLinksQueryKey, useCreateMarketplaceBundleLink,
  useGetMyMarketplaceBundleLinks, useUpdateMarketplaceBundleLink,
  type Listing, type SavedMarketplaceBundleLink,
} from '@workspace/api-client-react';
import { Link2, Package, Share2 } from 'lucide-react';
import { centsLabel } from '@/lib/marketplaceMoney';
import { BUNDLE_MAX, BUNDLE_MIN, listingTitle, stockOf } from '@/lib/marketplaceBundle';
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

function priceText(price: number) {
  return Number.isFinite(price) ? price.toFixed(2) : '';
}

function priceCents(raw: string) {
  if (!/^\d+(?:\.\d{0,2})?$/.test(raw)) return null;
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 999_999.99) return null;
  return Math.round(amount * 100);
}

export function MarketplaceBundleShare({ listings, meId }: { listings: Listing[]; meId?: string }) {
  const queryClient = useQueryClient();
  const [selected, setSelected] = useState<Listing[]>([]);
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [token, setToken] = useState('');
  const [notice, setNotice] = useState('');
  const [manual, setManual] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editPrices, setEditPrices] = useState<Record<string, string>>({});
  const createLink = useCreateMarketplaceBundleLink();
  const savedLinks = useGetMyMarketplaceBundleLinks({
    query: { queryKey: getGetMyMarketplaceBundleLinksQueryKey(), enabled: Boolean(meId), refetchInterval: 10_000 },
  });
  const updateLink = useUpdateMarketplaceBundleLink();
  const listingsById = useMemo(() => new Map(listings.map(item => [Number(item.id), item])), [listings]);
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

  if (!meId) return null;

  const selectedIds = new Set(selected.map(item => item.id));
  const pricesInCents = selected.map(item => priceCents(prices[item.id] ?? priceText(Number(item.price))));
  const totalCents = pricesInCents.reduce<number>((sum, cents) => sum + (cents ?? 0), 0);
  const isValid = selected.length >= BUNDLE_MIN && selected.length <= BUNDLE_MAX &&
    pricesInCents.every((cents): cents is number => cents !== null) && totalCents <= 99_999_999;
  const shareUrl = token ? marketplaceBundleShareUrl(token) : '';
  const resetLink = () => {
    setToken('');
    setNotice('');
    setManual(false);
  };
  const toggle = (listing: Listing) => {
    resetLink();
    const next = selected.some(item => item.id === listing.id)
      ? selected.filter(item => item.id !== listing.id)
      : selected[0] && selected[0].sellerZip !== listing.sellerZip
        ? [listing]
        : selected.length >= BUNDLE_MAX ? selected : [...selected, listing];
    setSelected(next);
    setPrices(currentPrices => {
      const nextPrices = Object.fromEntries(Object.entries(currentPrices).filter(([id]) => next.some(item => item.id === id)));
      for (const item of next) if (!(item.id in nextPrices)) nextPrices[item.id] = priceText(Number(item.price));
      return nextPrices;
    });
  };
  const updatePrice = (listingId: string, value: string) => {
    resetLink();
    setPrices(current => ({ ...current, [listingId]: value }));
  };
  const createBundleLink = () => {
    if (!isValid || createLink.isPending) return;
    setNotice('');
    setManual(false);
    const items = selected.map(item => ({
      listingId: Number(item.id),
      priceCents: priceCents(prices[item.id] ?? priceText(Number(item.price)))!,
    })).sort((a, b) => a.listingId - b.listingId);
    createLink.mutate({ data: { items } }, {
      onSuccess: result => {
        setToken(result.token);
        setNotice('Bundle link created. Share it with your buyer.');
        void queryClient.invalidateQueries({ queryKey: getGetMyMarketplaceBundleLinksQueryKey() });
      },
      onError: error => setNotice(error instanceof Error ? error.message : 'Could not create the bundle link. Refresh your listings and try again.'),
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

  const shareSaved = async (saved: SavedMarketplaceBundleLink) => {
    const url = marketplaceBundleShareUrl(saved.token);
    const nativeShare = (navigator as unknown as { share?: Navigator['share'] }).share;
    if (typeof nativeShare === 'function') {
      try {
        await nativeShare.call(navigator, { title: 'Marketplace bundle', text: 'A bundle of marketplace listings', url });
        setNotice('Bundle link is ready to share.');
        return;
      } catch (error) {
        if (error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Bundle link copied. Send it to your buyer.');
    } catch {
      setToken(saved.token);
      setManual(true);
      setNotice('Copy this saved bundle link and send it to your buyer.');
    }
  };

  const beginRevision = (saved: SavedMarketplaceBundleLink) => {
    setEditingId(saved.id);
    setEditPrices(Object.fromEntries(saved.items.map(item => [String(item.listingId), (item.priceCents / 100).toFixed(2)])));
    setNotice('');
  };

  const saveRevision = (saved: SavedMarketplaceBundleLink) => {
    const revised = saved.items.map(item => ({
      listingId: item.listingId,
      priceCents: priceCents(editPrices[String(item.listingId)] ?? ''),
    }));
    if (revised.some(item => item.priceCents === null)) {
      setNotice('Enter a valid price for every item before resending.');
      return;
    }
    const items = revised.map(item => ({ listingId: item.listingId, priceCents: item.priceCents! }));
    if (items.reduce((sum, item) => sum + item.priceCents, 0) > 99_999_999) {
      setNotice('The bundle total is too high. Lower one or more item prices.');
      return;
    }
    setNotice('');
    updateLink.mutate({ id: saved.id, data: { version: saved.version, items } }, {
      onSuccess: () => {
        setEditingId(null);
        setEditPrices({});
        setNotice('Updated bundle sent back to the buyer for review.');
        void queryClient.invalidateQueries({ queryKey: getGetMyMarketplaceBundleLinksQueryKey() });
      },
      onError: error => setNotice(error instanceof Error ? error.message : 'The bundle could not be updated. Refresh and try again.'),
    });
  };

  const savedStatus = (status: SavedMarketplaceBundleLink['status']) =>
    status === 'approved' ? 'Buyer approved · ready for checkout'
      : status === 'changes_requested' ? 'Buyer requested changes'
        : 'Waiting for buyer review';

  return <section className="bundle-panel surface" data-testid="section-seller-bundle-link">
    {savedLinks.data && savedLinks.data.length > 0 && <div className="bundle-saved" data-testid="section-saved-bundles">
      <div className="eyebrow">SAVED BUNDLES · BUYER REVIEW</div>
      <h3 className="story">Bundles you’ve shared</h3>
      <div className="bundle-saved-list">
        {savedLinks.data.map(saved => <article className="bundle-saved-card" key={saved.id} data-testid={`card-saved-bundle-${saved.id}`}>
          <div className="bundle-saved-card-head">
            <strong>{savedStatus(saved.status)}</strong>
            <button type="button" className="button-quiet" onClick={() => void shareSaved(saved)} data-testid={`button-share-saved-bundle-${saved.id}`}>Share link</button>
          </div>
          <ul>{saved.items.map(item => <li key={item.listingId}>
            <span>{listingsById.get(item.listingId) ? listingTitle(listingsById.get(item.listingId)!) : `Listing ${item.listingId}`}</span>
            <strong>{centsLabel(item.priceCents)}</strong>
          </li>)}</ul>
          {saved.buyerNote && <p className="bundle-buyer-note"><strong>Buyer’s request:</strong> {saved.buyerNote}</p>}
          {saved.status === 'changes_requested' && editingId !== saved.id && <button type="button" className="button-quiet" onClick={() => beginRevision(saved)} data-testid={`button-revise-saved-bundle-${saved.id}`}>Revise prices</button>}
          {editingId === saved.id && <div className="bundle-revision" data-testid={`form-revise-bundle-${saved.id}`}>
            {saved.items.map(item => {
              const listing = listingsById.get(item.listingId);
              const title = listing ? listingTitle(listing) : `Listing ${item.listingId}`;
              return <label className="bundle-price-row" key={item.listingId}>
                <span>{title}</span>
                <span className="bundle-price-input"><span aria-hidden="true">$</span>
                  <input type="number" min="0.01" max="999999.99" step="0.01" value={editPrices[String(item.listingId)] ?? ''} onChange={event => setEditPrices(current => ({ ...current, [String(item.listingId)]: event.target.value }))} aria-label={`Updated price for ${title}`} data-testid={`input-revised-bundle-price-${saved.id}-${item.listingId}`} />
                </span>
              </label>;
            })}
            <div className="bundle-revision-actions">
              <button type="button" className="button-gold" disabled={updateLink.isPending} onClick={() => saveRevision(saved)} data-testid={`button-save-revised-bundle-${saved.id}`}>{updateLink.isPending ? 'Saving…' : 'Save and resend'}</button>
              <button type="button" className="button-quiet" disabled={updateLink.isPending} onClick={() => { setEditingId(null); setEditPrices({}); }}>Cancel</button>
            </div>
          </div>}
        </article>)}
      </div>
      {savedLinks.isLoading && <p role="status">Loading saved bundles…</p>}
      {savedLinks.isError && <p className="form-error" role="alert">Saved bundles could not be loaded. Refresh My Listings and try again.</p>}
    </div>}
    <div className="bundle-head">
      <div>
        <div className="eyebrow"><Package size={14} /> SELLER BUNDLE LINK</div>
        <h2 className="story">Create a bundle for a buyer</h2>
        <p className="intro-copy">Choose 2–{BUNDLE_MAX} approved items from the same ship-from ZIP and set the price for each item in this bundle.</p>
      </div>
    </div>
    <div className="bundle-body">
      <div className="bundle-sellers">
        {groups.length ? groups.map(group => <fieldset key={group.zip} className="bundle-seller">
          <legend>Ships from ZIP {group.zip} <span>{group.listings.length} available</span></legend>
          {group.listings.map(listing => <label key={listing.id} className={`bundle-option ${selectedIds.has(listing.id) ? 'bundle-option-on' : ''}`}>
            <input type="checkbox" checked={selectedIds.has(listing.id)} onChange={() => toggle(listing)} data-testid={`checkbox-seller-bundle-${listing.id}`} />
            <span className="bundle-option-title">{listingTitle(listing)}{stockOf(listing) > 1 && <small> · {stockOf(listing)} available</small>}</span>
            <strong>{centsLabel(Math.round(Number(listing.price) * 100))}</strong>
          </label>)}
        </fieldset>) : <p className="bundle-empty">You need at least two approved, available sale listings from the same ship-from ZIP to create a bundle link.</p>}
      </div>
      <aside className="bundle-review" aria-live="polite">
        <div className="eyebrow">BUNDLE SUMMARY · SET EACH PRICE</div>
        {selected.length
          ? <ul>{selected.map(item => <li key={item.id} className="bundle-price-row">
            <span>{listingTitle(item)}</span>
            <label className="bundle-price-input"><span className="sr-only">Bundle price for {listingTitle(item)}</span>
              <span aria-hidden="true">$</span>
              <input type="number" min="0.01" max="999999.99" step="0.01" value={prices[item.id] ?? priceText(Number(item.price))} onChange={event => updatePrice(item.id, event.target.value)} data-testid={`input-bundle-price-${item.id}`} />
            </label>
          </li>)}</ul>
          : <p className="bundle-empty">Select at least two of your available listings.</p>}
        {selected.length > 0 && <div className="money-row"><span>Bundle item total</span><strong>{centsLabel(totalCents)}</strong></div>}
        <p className="order-meta">Prices apply only to this link; your public listing prices stay unchanged. The link does not reserve items, and anyone with it can check out while the listings remain available. Shipping is calculated for the buyer.</p>
        <button type="button" className="button-gold" disabled={!isValid || createLink.isPending} onClick={createBundleLink} data-testid="button-share-marketplace-bundle">
          <Link2 size={15} />
          {createLink.isPending ? 'Creating link…' : !isValid ? `Select ${Math.max(0, BUNDLE_MIN - selected.length)} more or enter valid prices` : 'Create bundle link'}
        </button>
        {token && <button type="button" className="button-quiet" onClick={() => void share()} data-testid="button-share-created-marketplace-bundle">
          {typeof (navigator as unknown as { share?: unknown }).share === 'function' ? <Share2 size={15} /> : <Link2 size={15} />}
          Share link
        </button>}
        {notice && <p role="status" data-testid="text-bundle-share-notice">{notice}</p>}
        {manual && <label>Bundle link<input className="input-night" readOnly value={shareUrl} onFocus={event => event.currentTarget.select()} data-testid="input-bundle-share-url" /></label>}
        {selected.length > 0 && <button type="button" className="text-button" onClick={() => { setSelected([]); setPrices({}); resetLink(); }} data-testid="button-clear-seller-bundle">Clear selection</button>}
      </aside>
    </div>
  </section>;
}

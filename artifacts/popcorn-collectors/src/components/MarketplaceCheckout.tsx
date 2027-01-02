import { lazy, Suspense, useEffect, useMemo, useState, type FormEvent } from 'react';
import { getGetListingsQueryKey, useCheckoutListing, useGetListings, useQuoteListingShipping, type Listing, type MarketplaceDeliveryAddress, type MarketplaceShippingQuote } from '@workspace/api-client-react';
import { Minus, Plus, X } from 'lucide-react';
import { apiFailure } from './CollectorProfileGate';
import { centsLabel } from '@/lib/marketplaceMoney';
import { COUNTRIES } from '@/lib/countries';
import { BUYER_SHIPPING_POLICY } from '@/lib/shippingPolicy';
import { marketplacePhotoUrl } from '@/lib/marketplacePhotoUrl';
import {
  MAX_CHECKOUT_UNITS, checkoutRequest, clampQuantity, crossSellCandidates, listingTitle, maxQuantity,
  sellerAllowsBundling, stockOf, totalUnits, validateCheckoutLines, type CheckoutLine,
} from '@/lib/marketplaceBundle';

export const CROSS_SELL_PROMPT = 'Select more items to save on shipping';
const cents = (price: number) => Math.round(price * 100);
const MakeBundleOfferButton = lazy(() => import('./MarketplaceOffers').then(module => ({ default: module.MakeBundleOfferButton })));

export function MarketplaceCheckout({ listing, close, bundleListings, bundleToken, acceptedBundleOfferCents, meId, guest = false, marketplaceListings }: { listing: Listing; close: () => void; bundleListings?: Listing[]; bundleToken?: string; acceptedBundleOfferCents?: number; meId?: string; guest?: boolean; marketplaceListings?: Listing[] }) {
  const [lines, setLines] = useState<CheckoutLine[]>(() => (bundleListings?.length ? bundleListings : [listing]).map(l => ({ listing: l, quantity: 1 })));
  const [address, setAddress] = useState<MarketplaceDeliveryAddress>({ name: '', line1: '', line2: '', city: '', state: '', postalCode: '', country: 'US' });
  const [email, setEmail] = useState('');
  const [shipping, setShipping] = useState<MarketplaceShippingQuote | null>(null);
  const [size, setSize] = useState('');
  const [error, setError] = useState('');
  const [guestBusy, setGuestBusy] = useState(false);
  const rate = useQuoteListingShipping(), checkout = useCheckoutListing();
  const memberListings = useGetListings({ query: { queryKey: getGetListingsQueryKey(), enabled: !guest && !marketplaceListings, refetchInterval: 10_000 } });
  const all = marketplaceListings ?? memberListings.data;
  const listingsLoaded = marketplaceListings ? true : Boolean(memberListings.isSuccess);
  useEffect(()=>{
    if (!listingsLoaded || !all) return;
    let changed=false;
    const next=lines.map(line=>{
      const current=all.find(item=>item.id===line.listing.id);
      const fresh=current
        ? bundleToken ? {...current,price:line.listing.price} : current
        : {...line.listing,quantityAvailable:0,status:'unavailable'};
      if (['quantityAvailable','bundleEligible',...(bundleToken?[]:['price']),'reviewVersion','status'].some(key=>
        fresh[key as keyof Listing]!==line.listing[key as keyof Listing])) {
        changed=true;return {...line,listing:fresh};
      }
      return line;
    });
    if (changed) {
      setLines(next);setShipping(null);
      setError('Availability or listing details changed. Review your items and calculate shipping again.');
    }
  },[all,listingsLoaded,lines]);
  const busy = rate.isPending || checkout.isPending || guestBusy;
  const isUS = address.country === 'US';
  const primary = lines[0]?.listing ?? listing;
  const isPrintify = primary.fulfillmentType === 'printify';
  const printifySizes = primary.sizes ?? [];
  // A print-on-demand listing with exactly one variant (the trucker hat
  // is one size) has no size to pick: preselect it, so the buyer is never
  // blocked by the size-required check on a one-option "choice".
  // Multi-size tees are unaffected — their buyers still pick.
  useEffect(() => {
    if (isPrintify && printifySizes.length === 1 && !size) setSize(printifySizes[0]!);
  }, [isPrintify, printifySizes, size]);
  const fixedBundleOffer = Boolean(acceptedBundleOfferCents && bundleListings?.length);
  const selectedIds = new Set(lines.map(l => l.listing.id));
  const locked = lines.some(l => !sellerAllowsBundling(l.listing));
  const candidates = useMemo(() => locked ? [] : crossSellCandidates(all ?? [], primary, meId), [all, primary, meId, locked]);
  const others = fixedBundleOffer ? [] : candidates.filter(l => !selectedIds.has(l.id));
  const units = totalUnits(lines);
  const listedCents = lines.reduce((n, l) => n + cents(l.listing.price) * l.quantity, 0);
  const multi = lines.length > 1 || units > 1;
  const invalidate = () => { setShipping(null); setError(''); };
  const setQty = (id: string, raw: number) => { setLines(cur => cur.map(l => l.listing.id === id ? { ...l, quantity: clampQuantity(raw, maxQuantity(l, cur)) } : l)); invalidate(); };
  const add = (l: Listing) => { if (units >= MAX_CHECKOUT_UNITS) return; setLines(cur => [...cur, { listing: l, quantity: 1 }]); invalidate(); };
  const remove = (id: string) => { setLines(cur => cur.length > 1 ? cur.filter(l => l.listing.id !== id) : cur); invalidate(); };
  const update = (key: keyof MarketplaceDeliveryAddress, value: string) => { setAddress(current => ({ ...current, [key]: value })); invalidate(); };
  const failure = (e: unknown) => setError(e instanceof Error ? e.message : apiFailure(e).data?.error ?? 'Could not complete this step. Please try again.');
  const acceptShipping = (quote: MarketplaceShippingQuote) => {
    if (fixedBundleOffer && quote.itemCents !== acceptedBundleOfferCents) {
      setShipping(null);
      setError('The accepted bundle offer changed or is no longer available. Close checkout and review Offers before paying.');
      return;
    }
    setShipping(quote);
  };
  const calculate = (e: FormEvent) => {
    e.preventDefault(); setError('');
    if (guest && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Enter a valid email for your receipt and private order link.'); return; }
    if (isPrintify && !size) { setError('Choose a size for your tee first.'); return; }
    const problem = validateCheckoutLines(lines); if (problem) { setError(problem); return; }
    const { routeId, extra } = checkoutRequest(lines);
    const requestExtra = { ...extra, ...(bundleToken ? { bundleToken } : {}), ...(isPrintify ? { size } : {}) };
    if (guest) {
      setGuestBusy(true);
      void fetch(`/api/marketplace/listings/${routeId}/shipping-quote`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify({ email: email.trim(), postalCode: address.postalCode, country: address.country, ...requestExtra }),
      }).then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Shipping could not be calculated.');
        acceptShipping(data as MarketplaceShippingQuote);
      }).catch(failure).finally(() => setGuestBusy(false));
    } else {
      rate.mutate({ id: routeId, data: { postalCode: address.postalCode, country: address.country, ...requestExtra } }, { onSuccess: acceptShipping, onError: failure });
    }
  };
  const pay = () => {
    if (!shipping) return;
    if (Date.parse(shipping.expiresAt) <= Date.now()) { setShipping(null); setError('Your quote expired. Calculate shipping again.'); return; }
    const problem = validateCheckoutLines(lines); if (problem) { setError(problem); return; }
    setError('');
    const { routeId, extra } = checkoutRequest(lines);
    const requestExtra = { ...extra, ...(bundleToken ? { bundleToken } : {}), ...(isPrintify ? { size } : {}) };
    if (guest) {
      setGuestBusy(true);
      void fetch(`/api/marketplace/listings/${routeId}/checkout`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
         body: JSON.stringify({ email: email.trim(), quoteToken: shipping.quoteToken, address, ...requestExtra }),
      }).then(async response => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Checkout could not be opened.');
        window.location.assign(data.url);
      }).catch(failure).finally(() => setGuestBusy(false));
    } else {
      checkout.mutate({ id: routeId, data: { quoteToken: shipping.quoteToken, address, ...requestExtra } }, { onSuccess: result => window.location.assign(result.url), onError: failure });
    }
  };
  return <div className="modal-backdrop" role="presentation">
    <section className="modal surface checkout-modal" role="dialog" aria-modal="true" aria-labelledby="shipping-title">
      <div className="modal-head"><div><div className="eyebrow">REVIEW YOUR PURCHASE</div><h2 className="story" id="shipping-title">Delivery &amp; shipping</h2></div>
        <button type="button" className="button-quiet" onClick={close} disabled={busy}>Close</button></div>
      <p data-testid="text-bundle-summary">{lines.length > 1 ? `${lines.length} listings from ${primary.memberName}` : `${primary.bucketName} from ${primary.memberName}`} · one package, one address, one tracking number. Worldwide delivery.</p>
      {fixedBundleOffer&&<p className="order-meta" data-testid="text-accepted-bundle-offer">Accepted bundle offer: {centsLabel(acceptedBundleOfferCents!)} for one of each selected listing. Shipping is calculated separately.</p>}
      <ul className="checkout-lines" data-testid="list-bundle-items">{lines.map(line => { const max = maxQuantity(line, lines); const l = line.listing; return <li key={l.id} className="checkout-line" data-testid={`row-checkout-${l.id}`}>
        {l.photoUrls?.[0] ? <img src={marketplacePhotoUrl(l.photoUrls[0], 'thumbnail')} alt="" className="checkout-thumb" loading="lazy" decoding="async" /> : <span className="checkout-thumb" aria-hidden="true" />}
        <div className="checkout-line-main"><strong>{listingTitle(l)}</strong>
          <small>{centsLabel(cents(l.price))} each{l.saleUnit === 'set' ? ` · set of ${l.itemCount}` : ''} · {stockOf(l)} available{!sellerAllowsBundling(l) ? ' · Not eligible for bundling' : ''}</small></div>
        <div className="qty-stepper" aria-label={`Quantity for ${listingTitle(l)}`}>
          <button type="button" className="icon-only" disabled={busy || fixedBundleOffer || Boolean(bundleToken) || line.quantity <= 1} onClick={() => setQty(l.id, line.quantity - 1)} aria-label="Decrease quantity"><Minus size={14} /></button>
          <input className="input-night" type="number" min={1} max={max} step={1} value={line.quantity} disabled={busy || fixedBundleOffer || Boolean(bundleToken) || max <= 1} onChange={e => setQty(l.id, Number(e.target.value))} aria-label={`Quantity of ${listingTitle(l)}`} data-testid={`input-qty-${l.id}`} />
          <button type="button" className="icon-only" disabled={busy || fixedBundleOffer || Boolean(bundleToken) || line.quantity >= max} onClick={() => setQty(l.id, line.quantity + 1)} aria-label="Increase quantity"><Plus size={14} /></button>
        </div>
        {lines.length > 1 && !fixedBundleOffer && !bundleToken && <button type="button" className="icon-only" disabled={busy} onClick={() => remove(l.id)} aria-label={`Remove ${listingTitle(l)}`} data-testid={`button-remove-checkout-${l.id}`}><X size={14} /></button>}
      </li>; })}</ul>
      {locked && <p className="order-meta" data-testid="text-not-bundle">This seller marked {lines.length === 1 ? 'this item' : 'an item'} as not eligible for bundling, so it is bought alone, one at a time.</p>}
      {multi && <div className="money-row"><span>Listed subtotal ({units} {units === 1 ? 'unit' : 'units'}, indicative)</span><strong data-testid="text-indicative-subtotal">{centsLabel(listedCents)}</strong></div>}
      <p className="order-meta" data-testid="text-buyer-ship-policy">{BUYER_SHIPPING_POLICY}</p>
      <p className="order-meta">Shipping is calculated before you pay.</p>
      {isPrintify && <div data-testid="printify-size-picker">
        <p className="order-meta">This tee is printed to order by Printify after you buy. Pick your size — it is locked to your order when shipping is calculated.</p>
        <div role="group" aria-label="Tee size" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {printifySizes.map(option => <button key={option} type="button" className={option === size ? 'button-gold' : 'button-quiet'}
            aria-pressed={option === size} data-testid={`button-size-${option}`}
            onClick={() => { setSize(option); invalidate(); }}>{option}</button>)}
        </div>
        {size && <p className="order-meta" data-testid="text-selected-size">Size: <strong>{size}</strong></p>}
      </div>}
      {guest && <><label>Email for receipt and order updates<input className="input-night" type="email" required maxLength={320} autoComplete="email" value={email} onChange={e => { setEmail(e.target.value); setShipping(null); }} data-testid="input-guest-email" /></label><p className="order-meta">We’ll email a private link to manage delivery and tracking. You can create an app account after purchase instead.</p></>}
      <form className="form-stack" onSubmit={calculate}>
        <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0 }} className="form-stack">
          <label>Recipient name<input className="input-night" required maxLength={200} autoComplete="shipping name" value={address.name} onChange={e => update('name', e.target.value)} /></label>
          <label>Street address<input className="input-night" required maxLength={200} autoComplete="shipping address-line1" value={address.line1} onChange={e => update('line1', e.target.value)} /></label>
          <label>Apartment / suite (optional)<input className="input-night" maxLength={200} autoComplete="shipping address-line2" value={address.line2} onChange={e => update('line2', e.target.value)} /></label>
          <label>City<input className="input-night" required maxLength={200} autoComplete="shipping address-level2" value={address.city} onChange={e => update('city', e.target.value)} /></label>
          <label>Country<select className="input-night" required autoComplete="shipping country" value={address.country} onChange={e => update('country', e.target.value)} data-testid="select-delivery-country">
            {COUNTRIES.map(c => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select></label>
          <label>{isUS ? 'State (two-letter code)' : 'State / province / region'}<input className="input-night" required maxLength={isUS ? 2 : 100} {...(isUS ? { pattern: '[A-Za-z]{2}' } : {})} autoComplete="shipping address-level1" value={address.state} onChange={e => update('state', e.target.value)} /></label>
          <label>Delivery ZIP / postal code<input className="input-night" required inputMode={isUS ? 'numeric' : 'text'} maxLength={12} {...(isUS ? { pattern: '[0-9]{5}(-[0-9]{4})?' } : {})} autoComplete="shipping postal-code" value={address.postalCode} onChange={e => update('postalCode', e.target.value)} data-testid="input-delivery-zip" /></label>
          {!isUS && <p className="order-meta">International delivery: the carrier rate is calculated before you pay. Any import duties or taxes charged by your country are yours to pay on delivery.</p>}
          <button className="button-quiet" type="submit">{rate.isPending ? 'Calculating…' : 'Calculate shipping'}</button>
        </fieldset>
      </form>
      {shipping && <div className="listing-fee-preview" data-testid="shipping-review">
        <div className="money-row"><span>{multi ? `Items (${units})` : 'Item price'}</span><strong>{centsLabel(shipping.itemCents)}</strong></div>
        <div className="money-row"><span>Shipping{shipping.estimated ? ' (estimated)' : ''}</span><strong>{centsLabel(shipping.shippingCents)}</strong></div>
        <p>{shipping.label}{shipping.estimated && ' — calculated from package weight, dimensions and approximate ZIP distance; not a carrier-guaranteed rate.'}{shipping.testRate && ' — sandbox rate for testing only, not a live postage quote.'}</p>
        {multi && <p className="order-meta">Item total and combined shipping are from the checkout quote, including any accepted offers.</p>}
        <div className="money-row money-total"><span>Buyer total</span><strong>{centsLabel(shipping.grossCents)}</strong></div>
        <p>Delivery to {address.postalCode}. To change the destination or items, edit them and calculate shipping again.</p>
        <button type="button" className="button-gold" disabled={busy} onClick={pay} data-testid="button-confirm-checkout">
          {checkout.isPending ? 'Opening Stripe…' : `Continue to payment · ${centsLabel(shipping.grossCents)}`}
        </button>
      </div>}
      {error && <p className="form-error" role="alert">{error}</p>}
      {!guest && !fixedBundleOffer && lines.length>1 && lines.every(line=>line.quantity===1) &&
        <Suspense fallback={null}><MakeBundleOfferButton listings={lines.map(line=>line.listing)} /></Suspense>}
       {!bundleToken && others.length > 0 && <section className="cross-sell" data-testid="section-cross-sell">
        <h3 className="story" data-testid="text-cross-sell-prompt">{CROSS_SELL_PROMPT}</h3>
        <p className="order-meta">More from {primary.memberName}. Combined shipping can reduce costs; the final carrier quote decides the amount.</p>
        <ul>{others.map(l => <li key={l.id} className="cross-sell-item" data-testid={`card-cross-sell-${l.id}`}>
          {l.photoUrls?.[0] ? <img src={marketplacePhotoUrl(l.photoUrls[0], 'thumbnail')} alt={listingTitle(l)} className="checkout-thumb" loading="lazy" decoding="async" /> : <span className="checkout-thumb" aria-hidden="true" />}
          <div className="checkout-line-main"><strong>{listingTitle(l)}</strong><small>{centsLabel(cents(l.price))} each · {stockOf(l)} available</small></div>
          <button type="button" className="small-action" disabled={busy || units >= MAX_CHECKOUT_UNITS} onClick={() => add(l)} data-testid={`button-add-bundle-${l.id}`}>Add to bundle</button>
        </li>)}</ul>
      </section>}
    </section>
  </div>;
}

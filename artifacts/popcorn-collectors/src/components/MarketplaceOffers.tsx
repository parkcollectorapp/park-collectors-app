import { lazy, Suspense, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { BellRing, HandCoins, Tag } from 'lucide-react';
import {
  useGetMarketplaceOffers, useCreateMarketplaceOffer, useRespondMarketplaceOffer, useGetMyProfile, useGetListings,
  getGetMarketplaceOffersQueryKey, getGetMyProfileQueryKey, getGetListingsQueryKey,
} from '@workspace/api-client-react';
import type { Listing, MarketplaceOffer, MarketplaceOfferItemPrice } from '@workspace/api-client-react';
import { apiFailure } from './CollectorProfileGate';
import { centsLabel } from '@/lib/marketplaceMoney';
import './marketplace-offers.css';

const MAX_CENTS = 99_999_999;
const errText = (e: unknown, fallback: string) => apiFailure(e).data?.error ?? fallback;
const MarketplaceCheckout = lazy(() => import('./MarketplaceCheckout').then(module => ({ default: module.MarketplaceCheckout })));

/** Strict dollars-and-cents parse: digits with optional . and 1-2 decimals. Returns cents or an error. */
export function parseOfferCents(raw: string): { cents: number } | { error: string } {
  const v = raw.trim().replace(/^\$/, '');
  if (!v) return { error: 'Enter an offer amount.' };
  if (!/^\d+(\.\d{1,2})?$/.test(v)) return { error: 'Use a dollar amount like 42 or 42.50 (no more than two decimals).' };
  const [whole, frac = ''] = v.split('.');
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
  if (!Number.isSafeInteger(cents) || cents < 1) return { error: 'Offer must be at least $0.01.' };
  if (cents > MAX_CENTS) return { error: `Offer cannot exceed ${centsLabel(MAX_CENTS)}.` };
  return { cents };
}

export const OPEN_STATUSES = ['pending', 'countered'];
export const isOpen = (o: MarketplaceOffer) => OPEN_STATUSES.includes(o.status);
export const canRespond = (o: MarketplaceOffer, meId?: string) => Boolean(meId) && meId !== o.proposerId && isOpen(o) && o.available && (meId === o.buyerId || meId === o.sellerId);
export const awaitingMe = (offers: MarketplaceOffer[], meId?: string) => offers.filter(o => canRespond(o, meId));

const statusLabel: Record<string, string> = { pending: 'Pending', countered: 'Countered', accepted: 'Accepted', declined: 'Declined', expired: 'Expired', canceled: 'Canceled', withdrawn: 'Withdrawn' };

function useOffers(enabled = true) {
  return useGetMarketplaceOffers({ query: { queryKey: getGetMarketplaceOffersQueryKey(), enabled, refetchInterval: 10_000 } });
}

function AmountModal({ title, eyebrow, note, submitLabel, busy, error, onSubmit, close, testPrefix, amountLabel = 'Item price offer (USD)' }: {
  title: string; eyebrow: string; note: string; submitLabel: string; busy: boolean; error: string;
  onSubmit: (cents: number) => void; close: () => void; testPrefix: string; amountLabel?: string;
}) {
  const [value, setValue] = useState('');
  const [local, setLocal] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const r = parseOfferCents(value);
    if ('error' in r) { setLocal(r.error); return; }
    setLocal(''); onSubmit(r.cents);
  };
  return <div className="modal-backdrop" role="presentation">
    <section className="modal surface offer-modal" role="dialog" aria-modal="true" aria-labelledby={`${testPrefix}-title`}>
      <div className="modal-head"><div><div className="eyebrow">{eyebrow}</div><h2 className="story" id={`${testPrefix}-title`}>{title}</h2></div>
        <button type="button" className="button-quiet" onClick={close} disabled={busy} data-testid={`button-close-${testPrefix}`}>Close</button></div>
      <form className="form-stack" onSubmit={submit} noValidate>
        <label>{amountLabel}
          <span className="offer-input"><span aria-hidden="true">$</span><input className="input-night" inputMode="decimal" autoFocus value={value} disabled={busy}
            onChange={e => { setValue(e.target.value); setLocal(''); }} placeholder="0.00" data-testid={`input-${testPrefix}-amount`} /></span>
        </label>
        <p className="order-meta">{note}</p>
        <button className="button-gold form-submit" type="submit" disabled={busy} data-testid={`button-submit-${testPrefix}`}>{busy ? 'Sending…' : submitLabel}</button>
        {(local || error) && <p className="form-error" role="alert">{local || error}</p>}
      </form>
    </section>
  </div>;
}

function BundleCounterModal({ offer, listings, busy, error, onSubmit, close }: {
  offer: MarketplaceOffer; listings?: Listing[]; busy: boolean; error: string;
  onSubmit: (amountCents: number, itemPrices: MarketplaceOfferItemPrice[]) => void; close: () => void;
}) {
  const [values, setValues] = useState<Record<number,string>>(() => Object.fromEntries(
    (offer.bundleItemPrices ?? []).map(item => [item.listingId, (item.amountCents / 100).toFixed(2)]),
  ));
  const [local, setLocal] = useState('');
  const details = offer.bundleListingIds.map((listingId,index) => {
    const listing = listings?.find(item => Number(item.id) === listingId);
    return {
      listingId,
      title: listing?.itemTitle || listing?.bucketName || offer.bundleTitles[index] || `Bundle item ${index + 1}`,
      askingCents: listing ? Math.round(listing.price * 100) : undefined,
    };
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = details.map(item => ({ listingId:item.listingId, parsed:parseOfferCents(values[item.listingId] ?? '') }));
    const invalid = parsed.find(item => 'error' in item.parsed);
    if (invalid) { setLocal(`${details.find(item => item.listingId === invalid.listingId)?.title ?? 'Each item'} needs a valid price.`); return; }
    const itemPrices = parsed.map(item => ({ listingId:item.listingId, amountCents:(item.parsed as {cents:number}).cents }));
    const amountCents = itemPrices.reduce((sum,item)=>sum+item.amountCents,0);
    if (!Number.isSafeInteger(amountCents) || amountCents > MAX_CENTS) {
      setLocal(`The bundle total cannot exceed ${centsLabel(MAX_CENTS)}.`); return;
    }
    setLocal('');
    onSubmit(amountCents,itemPrices);
  };
  const parsedValues = details.map(item => parseOfferCents(values[item.listingId] ?? ''));
  const totalCents = parsedValues.every((item): item is {cents:number} => 'cents' in item)
    ? parsedValues.reduce((sum,item)=>sum+item.cents,0)
    : 0;
  return <div className="modal-backdrop" role="presentation">
    <section className="modal surface offer-modal bundle-counter-modal" role="dialog" aria-modal="true" aria-labelledby={`bundle-counter-${offer.id}-title`}>
      <div className="modal-head"><div><div className="eyebrow">ITEM-BY-ITEM COUNTER</div><h2 className="story" id={`bundle-counter-${offer.id}-title`}>Counter this bundle</h2></div>
        <button type="button" className="button-quiet" onClick={close} disabled={busy} data-testid={`button-close-bundle-counter-${offer.id}`}>Close</button></div>
      <form className="form-stack" onSubmit={submit} noValidate>
        <p className="order-meta">Set a price for every item. The counter total is their sum; shipping is calculated separately.</p>
        <div className="bundle-counter-items">
          {details.map(item=><label className="bundle-counter-row" key={item.listingId}>
            <span><strong>{item.title}</strong>{item.askingCents !== undefined && <small>Listed at {centsLabel(item.askingCents)}</small>}</span>
            <span className="offer-input"><span aria-hidden="true">$</span><input className="input-night" inputMode="decimal" value={values[item.listingId] ?? ''} disabled={busy}
              onChange={event=>{setValues(current=>({...current,[item.listingId]:event.target.value}));setLocal('');}}
              placeholder="0.00" aria-label={`Counter price for ${item.title}`} data-testid={`input-bundle-counter-${offer.id}-${item.listingId}`} /></span>
          </label>)}
        </div>
        <div className="bundle-counter-total"><span>Counter total</span><strong data-testid={`text-bundle-counter-total-${offer.id}`}>{centsLabel(totalCents)}</strong></div>
        <button className="button-gold form-submit" type="submit" disabled={busy || details.length < 2} data-testid={`button-submit-bundle-counter-${offer.id}`}>{busy ? 'Sending…' : 'Send itemized counteroffer'}</button>
        {(local || error) && <p className="form-error" role="alert">{local || error}</p>}
      </form>
    </section>
  </div>;
}

const SHIPPING_NOTE = 'Offers cover the item price only. Shipping is calculated separately at checkout.';

/** Buyer "Make an offer" button for a listing card. */
export function MakeOfferButton({ item, isOwn, signedIn = true }: { item: Listing; isOwn: boolean; signedIn?: boolean }) {
  const qc = useQueryClient();
  const create = useCreateMarketplaceOffer();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const eligible = signedIn && !isOwn && (item.type === 'sale' || item.type === 'both') && (item.status ?? 'listed') === 'listed' && item.reviewStatus === 'approved';
  if (!eligible) return null;
  const submit = (amountCents: number) => {
    setError('');
    create.mutate({ data: { listingId: Number(item.id), amountCents } }, {
      onSuccess: () => { setOpen(false); void qc.invalidateQueries({ queryKey: getGetMarketplaceOffersQueryKey() }); },
      onError: e => setError(errText(e, 'Your offer could not be sent. Please try again.')),
    });
  };
  return <>
    <button type="button" className="button-quiet offer-button" onClick={() => { setError(''); setOpen(true); }} data-testid={`button-make-offer-${item.id}`}><HandCoins size={15} />Make an offer</button>
    {open && <AmountModal title="Make an offer" eyebrow={item.bucketName} note={`Listed at ${centsLabel(Math.round(item.price * 100))}. ${SHIPPING_NOTE} The seller can accept, decline, or counter.`} submitLabel="Send offer" busy={create.isPending} error={error} onSubmit={submit} close={() => setOpen(false)} testPrefix="offer" />}
  </>;
}

/** Buyer offer button for the selected full bundle, priced as one item total. */
export function MakeBundleOfferButton({ listings }: { listings: Listing[] }) {
  const qc = useQueryClient();
  const create = useCreateMarketplaceOffer();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [sentFor, setSentFor] = useState('');
  const ordered = [...listings].sort((a,b)=>Number(a.id)-Number(b.id));
  const selectionKey = ordered.map(item=>item.id).join(',');
  const total = ordered.reduce((sum,item)=>sum+Math.round(item.price*100),0);
  const eligible = ordered.length>=2 && ordered.length<=20 &&
    ordered.every(item=>item.memberId===ordered[0].memberId && item.bundleEligible!==false && (item.quantityAvailable??1)>0 &&
      item.status==='listed' && item.reviewStatus==='approved') &&
    Boolean(ordered[0].sellerZip) && ordered.every(item=>item.sellerZip===ordered[0].sellerZip);
  if (!eligible) return null;
  const submit = (amountCents:number) => {
    setError('');
    create.mutate({data:{listingId:Number(ordered[0].id),listingIds:ordered.map(item=>Number(item.id)),amountCents}},{
      onSuccess:()=>{setOpen(false);setSentFor(selectionKey);void qc.invalidateQueries({queryKey:getGetMarketplaceOffersQueryKey()});},
      onError:e=>setError(errText(e,'Your bundle offer could not be sent. Refresh the listings and try again.')),
    });
  };
  return <>
    <button type="button" className="button-quiet offer-button" onClick={()=>{setError('');setOpen(true);}}
      data-testid="button-make-bundle-offer"><HandCoins size={15}/>Make an offer for this bundle</button>
    {sentFor===selectionKey&&<p className="order-meta" role="status">Bundle offer sent. Open Offers to see the seller’s response.</p>}
    {open&&<AmountModal title="Offer for this bundle" eyebrow={`${ordered.length} listings · ${ordered[0].memberName}`}
      note={`Listed total ${centsLabel(total)}. Your offer covers one of each selected listing. Shipping is calculated separately at checkout.`}
      submitLabel="Send bundle offer" busy={create.isPending} error={error} onSubmit={submit}
      close={()=>setOpen(false)} testPrefix="bundle-offer" amountLabel="Total bundle offer (USD)"/>}
  </>;
}

function OfferCard({ offer, meId, listing, bundleListings }: { offer: MarketplaceOffer; meId?: string; listing?: Listing; bundleListings?: Listing[] }) {
  const qc = useQueryClient();
  const respond = useRespondMarketplaceOffer();
  const [error, setError] = useState('');
  const [counterOpen, setCounterOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const isBuyer = meId === offer.buyerId;
  const mine = canRespond(offer, meId);
  const run = (action: 'accept' | 'decline' | 'counter', amountCents?: number, bundleItemPrices?: MarketplaceOfferItemPrice[]) => {
    if (action === 'decline' && !window.confirm('Decline this offer? This ends the negotiation.')) return;
    setError('');
    respond.mutate({ id: offer.id, data: { version: offer.version, action, ...(amountCents ? { amountCents } : {}), ...(bundleItemPrices ? {bundleItemPrices} : {}) } }, {
      onSuccess: () => { setCounterOpen(false); void qc.invalidateQueries({ queryKey: getGetMarketplaceOffersQueryKey() }); void qc.invalidateQueries({ queryKey: getGetListingsQueryKey() }); },
      onError: e => { setError(errText(e, 'That response could not be saved. The offer may have changed; refresh and try again.')); void qc.invalidateQueries({ queryKey: getGetMarketplaceOffersQueryKey() }); },
    });
  };
  const pendingAction = respond.isPending ? respond.variables?.data.action : undefined;
  const waitingOn = offer.proposerId === offer.buyerId ? offer.sellerName : offer.buyerName;
  const bundled = (offer.bundleListingIds?.length??0)>1;
  const listingBuyable = listing && (listing.status ?? 'listed') === 'listed' && listing.reviewStatus === 'approved' &&
    (!bundled || (bundleListings?.length===offer.bundleListingIds.length &&
      bundleListings.every(item=>(item.status??'listed')==='listed'&&item.reviewStatus==='approved')));
  return <article className={`offer-card ${mine ? 'offer-card-attention' : ''}`} data-testid={`card-offer-${offer.id}`}>
    <div className="offer-card-top">
      <span className={`offer-status offer-status-${offer.available ? offer.status : 'unavailable'}`} data-testid={`status-offer-${offer.id}`}>{offer.available ? (statusLabel[offer.status] ?? offer.status) : 'Listing unavailable'}</span>
      <span className="offer-role">{isBuyer ? `You are buying from ${offer.sellerName}` : `${offer.buyerName} is buying from you`}</span>
    </div>
    <h3 className="story">{offer.title}</h3>
    {bundled&&<p className="order-meta" data-testid={`text-offer-bundle-items-${offer.id}`}>Includes: {offer.bundleTitles.join(' · ')}</p>}
    {bundled && offer.bundleItemPrices?.length===offer.bundleListingIds.length && offer.bundleItemPrices.length>0 && <ul className="offer-item-prices" data-testid={`list-offer-item-prices-${offer.id}`}>
      {offer.bundleItemPrices.map(item=><li key={item.listingId}>{offer.bundleTitles[offer.bundleListingIds.indexOf(item.listingId)] ?? 'Bundle item'} <strong>{centsLabel(item.amountCents)}</strong></li>)}
    </ul>}
    <div className="offer-amount"><span>{offer.proposerId === meId ? 'Your proposal' : 'Their proposal'}</span><strong data-testid={`text-offer-amount-${offer.id}`}>{centsLabel(offer.amountCents)}</strong><small>{bundled?'bundle total':'item only'} · shipping separate</small></div>
    {!offer.available && isOpen(offer) && <p className="market-warning">This listing is no longer available, so this offer cannot continue.</p>}
    {offer.available && isOpen(offer) && !mine && <p className="order-meta">Waiting for {waitingOn} to respond.</p>}
    {offer.status === 'declined' && <p className="order-meta">This negotiation was declined and is closed.</p>}
    {offer.status === 'accepted' && !isBuyer && <p className="order-meta">Accepted. The buyer can check out at this price. Acceptance does not reserve the listing.</p>}
    {offer.status === 'accepted' && isBuyer && (offer.available && listingBuyable
      ? <><p className="order-meta">Accepted. {bundled?'Your bundle total':'Your item price'} of {centsLabel(offer.amountCents)} is applied at checkout; shipping is added there. {bundled&&'This covers one of each included listing. '}Acceptance does not reserve the listing.</p>
        <button type="button" className="button-gold" onClick={() => setCheckoutOpen(true)} data-testid={`button-offer-checkout-${offer.id}`}>Checkout at accepted price</button></>
      : <p className="market-warning">Accepted, but the listing is no longer available for checkout.</p>)}
    {mine && <div className="offer-actions">
      <button type="button" className="button-gold" disabled={respond.isPending} onClick={() => run('accept')} data-testid={`button-accept-offer-${offer.id}`}>{pendingAction === 'accept' ? 'Accepting…' : 'Accept'}</button>
      <button type="button" className="button-quiet" disabled={respond.isPending} onClick={() => setCounterOpen(true)} data-testid={`button-counter-offer-${offer.id}`}>Counter</button>
      <button type="button" className="small-action danger-action" disabled={respond.isPending} onClick={() => run('decline')} data-testid={`button-decline-offer-${offer.id}`}>{pendingAction === 'decline' ? 'Declining…' : 'Decline'}</button>
    </div>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {counterOpen && (bundled
      ? <BundleCounterModal offer={offer} listings={bundleListings} busy={respond.isPending} error={error}
          onSubmit={(total,items)=>run('counter',total,items)} close={()=>setCounterOpen(false)} />
      : <AmountModal title="Send a counteroffer" eyebrow={offer.title} note={`Current proposal ${centsLabel(offer.amountCents)}. ${SHIPPING_NOTE}`} submitLabel="Send counteroffer" busy={respond.isPending} error={error} onSubmit={c => run('counter', c)} close={() => setCounterOpen(false)} testPrefix={`counter-${offer.id}`} />)}
    {checkoutOpen && listing && <Suspense fallback={<p role="status">Preparing secure checkout…</p>}><MarketplaceCheckout listing={listing}
      {...(bundled?{bundleListings,acceptedBundleOfferCents:offer.amountCents}: {})} close={() => setCheckoutOpen(false)} /></Suspense>}
  </article>;
}

/** Private offers inbox for the signed-in buyer/seller. */
export function MarketplaceOffersPanel({ enabled = true }: { enabled?: boolean }) {
  const { data: me } = useGetMyProfile({ query: { queryKey: getGetMyProfileQueryKey(), enabled, retry: false } });
  const { data: offers, isLoading, isError, refetch } = useOffers(enabled && Boolean(me));
  const { data: listings } = useGetListings({ query: { queryKey: getGetListingsQueryKey(), enabled: enabled && Boolean(me) } });
  const [showArchived, setShowArchived] = useState(false);
  if (!enabled || !me) return null;
  const all = offers ?? [];
  const waiting = awaitingMe(all, me.id);
  const active = all.filter(isOpen);
  const archived = all.filter(o => !isOpen(o));
  const shown = showArchived ? archived : active;
  const byId = new Map((listings ?? []).map(l => [String(l.id), l]));
  return <section id="offers" className="offers-panel surface" aria-label="Your offers" data-testid="panel-offers">
    <div className="offers-head">
      <div><div className="eyebrow"><Tag size={12} /> PRIVATE NEGOTIATIONS</div><h2 className="story">Offers</h2></div>
      <span className="offers-count" data-testid="text-offers-pending">{showArchived ? `${archived.length} archived` : `${waiting.length} awaiting you`}</span>
    </div>
    {!showArchived && waiting.length > 0 && <p className="offers-alert" role="status" data-testid="alert-offers"><BellRing size={15} /> {waiting.length === 1 ? 'An offer is waiting for your response.' : `${waiting.length} offers are waiting for your response.`}</p>}
    {isLoading ? <div className="offers-skeleton" aria-label="Loading offers"><div className="skeleton" /><div className="skeleton" /></div>
      : isError ? <div className="offers-empty"><p>Offers could not be loaded.</p><button type="button" className="button-quiet" onClick={() => void refetch()} data-testid="button-retry-offers">Try again</button></div>
      : !shown.length ? <div className="offers-empty"><HandCoins size={22} /><p>{showArchived
        ? 'No archived offers yet.'
        : all.length
          ? 'No active offers. Accepted and declined offers are in your archive.'
          : 'No offers yet. Use Make an offer on a sale listing to start a private negotiation.'}</p></div>
      : <div className="offers-grid">{shown.map(o => <OfferCard key={o.id} offer={o} meId={me.id}
        listing={byId.get(String(o.listingId))}
        bundleListings={(o.bundleListingIds?.length??0)>1?o.bundleListingIds.map(id=>byId.get(String(id))).filter((item):item is Listing=>Boolean(item)):undefined} />)}</div>}
    {archived.length > 0 && <button type="button" className="clear-button" onClick={() => setShowArchived(!showArchived)} data-testid="button-toggle-archived-offers">{showArchived ? 'Back to active offers' : `View ${archived.length} archived`}</button>}
  </section>;
}

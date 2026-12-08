import { createContext, useContext, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { Clock, HandCoins, PackageSearch, RefreshCw, ShieldCheck, Sparkles, Undo2 } from 'lucide-react';
import {
  getGetMarketplaceOrdersQueryKey, getGetMyProfileQueryKey, useGetMyProfile, getGetReleaseRequestsQueryKey, getGetReleasesQueryKey,
  useAcceptReleaseRequest, useDeclineReleaseRequest, useCheckoutReleaseRequest, useGetReleaseRequests, useGetReleases,
  useRefundReleaseRequest, useSaveReleaseRequestOffer, useSyncReleaseRequest,
  useQuoteReleaseRequestShipping, type MarketplaceShippingQuote,
  type MarketplaceDeliveryAddress, type ReleaseRequest, type ReleaseRequestDashboard, type ReleaseRequestOffer,
  type ReleaseRequestOfferInputCategory,
} from '@workspace/api-client-react';
import { upcomingReferenceReleases } from '@/lib/newReleaseReferences';
import { isCalculatedRelease, isFutureReleaseDate } from '@workspace/api-zod/marketplace-policy';
import './release-requests.css';

export type OfferCategory = ReleaseRequestOfferInputCategory;
export const offerCategoryLabels: Record<OfferCategory, string> = {
  bucket: 'Popcorn Bucket', sippers: 'Sipper', pins: 'Pin', loungefly: 'Loungefly', medallions: 'Medallion', ears: 'Ears', 'ice-cream-buckets': 'Ice Cream Bucket',
};
export const centsText = (c: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(c / 100);
export const stateLabels: Record<string, string> = {
  checkout: 'Awaiting payment', open: 'Paid · waiting for a shopper', accepted: 'Accepted · in fulfillment',
  refunding: 'Canceled · refund in progress', refund_failed: 'Canceled · refund needs attention', refunded: 'Canceled · refunded',
  disputed: 'Disputed', canceled: 'Canceled',
};
const errMessage = (e: unknown, fallback: string) => {
  const d = (e as { data?: { error?: string } | null })?.data;
  return d?.error || fallback;
};
const errStatus = (e: unknown) => (e as { status?: number })?.status;
const POLL = { refetchInterval: 30_000, refetchIntervalInBackground: false, refetchOnWindowFocus: 'always' as const, staleTime: 10_000 };

/* ---------- Shared provider: one dashboard request for every card ---------- */
const Offers = createContext<{ offers: ReadonlyMap<string, ReleaseRequestOffer>; now: Date }>({ offers: new Map(), now: new Date() });
export function activeOfferMap(dashboard?: ReleaseRequestDashboard) {
  const map = new Map<string, ReleaseRequestOffer>();
  for (const o of dashboard?.offers ?? []) if (o.active) map.set(`${o.category}:${o.itemId}`, o);
  return map;
}
export function ReleaseRequestProvider({ memberId, children }: { memberId?: string; children: ReactNode }) {
  const q = useGetReleaseRequests({ query: { queryKey: getGetReleaseRequestsQueryKey(), enabled: Boolean(memberId), retry: false, ...POLL } });
  const map = useMemo(() => memberId && !q.isError ? activeOfferMap(q.data) : new Map<string, ReleaseRequestOffer>(), [memberId, q.data, q.isError]);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return <Offers.Provider value={{ offers: map, now }}>{children}</Offers.Provider>;
}
export function RequestReleaseButton({ category, itemId, name, releaseDate, buyNow = false }: { category: OfferCategory; itemId: string; name: string; releaseDate?: string | null; buyNow?: boolean }) {
  const { offers, now } = useContext(Offers);
  const offer = offers.get(`${category}:${itemId}`);
  const preorder = isFutureReleaseDate(releaseDate, now);
  const label = preorder ? 'Preorder' : 'Buy now';
  if (!offer) return buyNow ? <Link href={`/release-requests?category=${encodeURIComponent(category)}&item=${encodeURIComponent(itemId)}`}
    className="button-quiet rr-request-button" aria-label={`${label}, ${name}, awaiting owner pricing`} data-testid={`button-request-release-${category}-${itemId}`}>
    <PackageSearch size={15} aria-hidden="true" />{label} <small> · Price pending</small>
  </Link> : null;
  return <Link href={`/release-requests?offer=${encodeURIComponent(offer.id)}`} className="button-quiet rr-request-button"
    aria-label={`${label}, ${name}, ${centsText(offer.itemCents)} plus calculated shipping`} data-testid={`button-request-release-${category}-${itemId}`}>
    <PackageSearch size={15} aria-hidden="true" />{label} · {centsText(offer.itemCents)} + shipping
  </Link>;
}

/* ---------- Checkout attempt: one UUID per attempt, persisted across retries ---------- */
type Attempt = { requestId: string; offerId: string; offerVersion: string };
/** Scoped by signed-in member AND offer. Only ids live here; never addresses. */
export const attemptKey = (memberId: string, offerId: string) => `release-request-attempt:${memberId}:${offerId}`;
export function readAttempt(memberId: string, offerId: string): Attempt | null {
  try {
    const raw = sessionStorage.getItem(attemptKey(memberId, offerId));
    if (raw) { const a = JSON.parse(raw) as Attempt; if (a.requestId && a.offerId === offerId) return a; }
  } catch { /* storage unavailable */ }
  return null;
}
/** Only called on first visit or an explicit "Start another request". Never on errors. */
export function startAttempt(memberId: string, offer: ReleaseRequestOffer): Attempt {
  const a = { requestId: crypto.randomUUID(), offerId: offer.id, offerVersion: offer.version };
  try { sessionStorage.setItem(attemptKey(memberId, offer.id), JSON.stringify(a)); } catch { /* ignore */ }
  return a;
}
export const loadAttempt = (memberId: string, offer: ReleaseRequestOffer) => readAttempt(memberId, offer.id) ?? startAttempt(memberId, offer);

const blankAddress: MarketplaceDeliveryAddress = { name: '', line1: '', line2: '', city: '', state: '', postalCode: '', country: 'US' };
function AddressFields({ address, update }: { address: MarketplaceDeliveryAddress; update: (k: keyof MarketplaceDeliveryAddress, v: string) => void }) {
  return <>
    <label>Recipient name<input className="input-night" required maxLength={200} autoComplete="shipping name" value={address.name} onChange={e => update('name', e.target.value)} data-testid="input-rr-name" /></label>
    <label>Street address<input className="input-night" required maxLength={200} autoComplete="shipping address-line1" value={address.line1} onChange={e => update('line1', e.target.value)} data-testid="input-rr-line1" /></label>
    <label>Apartment / suite (optional)<input className="input-night" maxLength={200} autoComplete="shipping address-line2" value={address.line2} onChange={e => update('line2', e.target.value)} /></label>
    <div className="rr-row">
      <label>City<input className="input-night" required maxLength={200} autoComplete="shipping address-level2" value={address.city} onChange={e => update('city', e.target.value)} data-testid="input-rr-city" /></label>
      <label>State<input className="input-night" required maxLength={2} pattern="[A-Za-z]{2}" autoComplete="shipping address-level1" value={address.state} onChange={e => update('state', e.target.value.toUpperCase())} data-testid="input-rr-state" /></label>
      <label>ZIP<input className="input-night" required inputMode="numeric" maxLength={10} pattern="[0-9]{5}(-[0-9]{4})?" autoComplete="shipping postal-code" value={address.postalCode} onChange={e => update('postalCode', e.target.value)} data-testid="input-rr-zip" /></label>
    </div>
  </>;
}

function RequestCheckout({ offer, memberId, requests, close, preorder, releaseDate }: { offer: ReleaseRequestOffer; memberId: string; requests: ReleaseRequest[]; close: () => void; preorder: boolean; releaseDate?: string }) {
  const [address, setAddress] = useState(blankAddress);
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState('');
  const [conflict, setConflict] = useState(false);
  const [confirmNew, setConfirmNew] = useState(false);
  const [attempt, setAttempt] = useState(() => loadAttempt(memberId, offer));
  const known = requests.find(r => r.id === attempt.requestId);
  const priorDone = Boolean(known && known.state !== 'checkout');
  const stale = attempt.offerVersion !== offer.version;
  const blocked = priorDone || stale || conflict;
  const startAnother = () => { setAttempt(startAttempt(memberId, offer)); setConflict(false); setConfirmNew(false); setError(''); setAgreed(false); };
  const checkout = useCheckoutReleaseRequest();
  const calculated=isCalculatedRelease(offer.category,offer.itemId);
  const quoteMutation=useQuoteReleaseRequestShipping();
  const [quote,setQuote]=useState<MarketplaceShippingQuote|null>(null);
  const quoteSequence=useRef(0);
  const [clock,setClock]=useState(Date.now);
  useEffect(()=>{if(!calculated)return;const timer=setInterval(()=>setClock(Date.now()),1000);return()=>clearInterval(timer);},[calculated]);
  const currentQuote=quote&&Date.parse(quote.expiresAt)>clock?quote:null;
  const resumed=known?.state==='checkout'?known:undefined;
  const needsQuote=calculated&&!resumed;
  const total = resumed?.grossCents??offer.itemCents + (currentQuote?.shippingCents??0);
  const busy = checkout.isPending;
  const calculate=()=>{
    const sequence=++quoteSequence.current;
    setQuote(null);setError('');setAgreed(false);
    quoteMutation.mutate({data:{offerId:offer.id,offerVersion:offer.version,postalCode:address.postalCode}},{
      onSuccess:value=>{if(sequence===quoteSequence.current){setClock(Date.now());setQuote(value);}},
      onError:err=>{if(sequence===quoteSequence.current)setError(errMessage(err,'Shipping could not be calculated. No payment was started.'));},
    });
  };
  const submit = (e: FormEvent) => {
    e.preventDefault(); if (busy || blocked || needsQuote&&!currentQuote) return; setError('');
    checkout.mutate({ data: { requestId: attempt.requestId, offerId: attempt.offerId, offerVersion: attempt.offerVersion,
      ...(calculated&&currentQuote?{quoteToken:currentQuote.quoteToken}:{}),address: { ...address, state: address.state.toUpperCase() } } }, {
      onSuccess: r => window.location.assign(r.url),
      onError: err => {
        // A 409 may mean this exact request was already paid (lost response). Keep the same id.
        if (errStatus(err) === 409) { setConflict(true); setError(errMessage(err, 'This request may already be paid or in progress.')); return; }
        setError(errMessage(err, 'Checkout could not open. Your request number is kept, so trying again will not create a second purchase.'));
      },
    });
  };
  return <section className="rr-panel surface reveal" aria-labelledby="rr-checkout-title" data-testid="panel-request-checkout">
    <div className="rr-panel-head"><div><div className="eyebrow">REQUEST A NEW RELEASE</div><h2 className="story" id="rr-checkout-title">{offer.title}</h2><p className="rr-sub">{offerCategoryLabels[offer.category]}</p></div>
      <button type="button" className="button-quiet" onClick={close} disabled={busy} data-testid="button-close-checkout">Close</button></div>
    {known?.state === 'checkout' && !blocked && <p className="community-note" data-testid="text-resume-attempt">You already started this request. Continuing uses the same request, so you will not be charged twice.</p>}
    <div className="rr-receipt" data-testid="receipt-request-total">
      <div className="money-row"><span>Item and shopper sourcing</span><strong>{centsText(resumed?.itemCents??offer.itemCents)}</strong></div>
      <div className="money-row"><span>Shipping {resumed?'(saved)':'(calculated)'}</span><strong>{resumed?centsText(resumed.shippingCents):currentQuote?centsText(currentQuote.shippingCents):'Calculate below'}</strong></div>
      <div className="money-row money-total"><span>{needsQuote&&!currentQuote?'Item price before shipping':'Total today, shipping included'}</span><strong data-testid="text-request-total">{centsText(total)}</strong></div>
      {resumed&&calculated&&<p className="rr-foot">Your earlier checkout keeps its saved shipping rate, total and address. Enter the same address to continue; no second charge or silent repricing.</p>}
      {calculated&&<p className="rr-foot">Processing is already handled by the app and deducted from seller proceeds. No extra buyer processing fee.</p>}
      {calculated&&currentQuote&&!resumed&&<p className="rr-foot" role="status">{currentQuote.label}{currentQuote.estimated?' · Estimated using the app’s package defaults.':''} · Shipping calculated from EPCOT; final total shown before payment.</p>}
    </div>
    <ul className="rr-policy">
      {preorder&&releaseDate&&<li><Clock size={15} aria-hidden="true" />Preorder: expected release {releaseDateText(releaseDate)}. The five-day ship-by target starts after release or acceptance, whichever is later. Late orders are not automatically canceled or refunded. Availability is not guaranteed.</li>}
      {offer.category==='bucket'&&offer.itemId==='310'&&<li><Clock size={15} aria-hidden="true" />2026 Animal Kingdom re-release. Five-day ship-by target starts at acceptance; late orders are not automatically canceled or refunded. Availability is not guaranteed.</li>}
      <li><ShieldCheck size={15} aria-hidden="true" />You pay now. Your request then goes to every Disney Shopper and Reseller; the first to accept fulfills it.</li>
      <li><Clock size={15} aria-hidden="true" />Requests stay open until a shopper accepts or the owner cancels and refunds you.</li>
    </ul>
    <form className="form-stack" onSubmit={submit}>
      <fieldset disabled={busy} className="form-stack rr-fieldset">
        <legend className="eyebrow">US DELIVERY ADDRESS · shared only with the accepting shopper</legend>
        <AddressFields address={address} update={(k, v) => {
          setAddress(c => ({ ...c, [k]: v }));
          if(k==='postalCode'){quoteSequence.current++;setQuote(null);setAgreed(false);}
        }} />
        {needsQuote&&<button type="button" className="button-quiet" disabled={busy||quoteMutation.isPending||!/^\d{5}(-\d{4})?$/.test(address.postalCode)} onClick={calculate} data-testid="button-calculate-rr-shipping">{quoteMutation.isPending?'Calculating…':'Calculate shipping'}</button>}
        <label className="confirm-check"><input type="checkbox" checked={agreed} onChange={e => setAgreed(e.target.checked)} data-testid="checkbox-request-terms" />I understand the owner can cancel and issue a full refund if a shopper cannot be found.</label>
        <button className="button-gold form-submit" type="submit" disabled={!agreed || busy || blocked || needsQuote&&!currentQuote} data-testid="button-pay-request">{busy ? 'Opening secure checkout…' : needsQuote&&!currentQuote?'Calculate shipping to continue':`Pay ${centsText(total)} and ${preorder ? 'preorder' : 'buy now'}`}</button>
      </fieldset>
    </form>
    {error && <p className="form-error" role="alert" data-testid="error-request-checkout">{error}</p>}
    {blocked && <div className="rr-confirm" role="status" data-testid="panel-prior-attempt">
      <p>{priorDone ? `Your earlier request for this release is ${(stateLabels[known!.state] ?? known!.state).toLowerCase()}.` : stale ? 'This price was updated after you started a request. Your earlier request is kept; check its status before paying again.' : 'Checkout reported a conflict. Your payment may already have gone through. Check this request before trying anything else.'}</p>
      <div className="rr-ticket-actions">
        <Link href={`/release-requests?request=${encodeURIComponent(attempt.requestId)}`} className="button-gold rr-small" data-testid="link-verify-attempt">Check this request</Link>
        {!confirmNew ? <button type="button" className="button-quiet rr-small" onClick={() => setConfirmNew(true)} data-testid="button-start-another">Start another request</button>
          : <><span className="rr-inline-confirm">This is a separate, new purchase.</span><button type="button" className="small-action danger-action" onClick={startAnother} data-testid="button-confirm-start-another">Yes, start a new purchase</button><button type="button" className="small-action" onClick={() => setConfirmNew(false)}>Keep</button></>}
      </div>
    </div>}
  </section>;
}

/* ---------- Stripe return verification ---------- */
function ReturnVerifier({ requestId, dashboard }: { requestId: string; dashboard?: ReleaseRequestDashboard }) {
  const qc = useQueryClient();
  const sync = useSyncReleaseRequest();
  const syncRef = useRef(sync.mutate); syncRef.current = sync.mutate;
  const [tries, setTries] = useState(0);
  const [failed, setFailed] = useState('');
  const request = dashboard?.requests.find(r => r.id === requestId);
  const unpaid = !request || request.state === 'checkout';
  useEffect(() => {
    if (!unpaid || tries >= 12) return;
    const t = setTimeout(() => {
      syncRef.current({ id: requestId }, {
        onSuccess: r => { setFailed(''); qc.setQueryData<ReleaseRequestDashboard>(getGetReleaseRequestsQueryKey(), old => old ? { ...old, requests: old.requests.some(x => x.id === r.id) ? old.requests.map(x => x.id === r.id ? r : x) : [r, ...old.requests] } : old); void qc.invalidateQueries({ queryKey: getGetReleaseRequestsQueryKey() }); },
        onError: e => setFailed(errMessage(e, 'We could not confirm payment yet.')),
        onSettled: () => setTries(n => n + 1),
      });
    }, tries === 0 ? 0 : 5000);
    return () => clearTimeout(t);
  }, [requestId, unpaid, tries, qc]);
  return <div className={`rr-verify surface ${unpaid ? '' : 'rr-verify-done'}`} role="status" data-testid="status-request-return">
    {unpaid ? <><RefreshCw size={17} className={tries < 12 ? 'rr-spin' : ''} aria-hidden="true" /><span>{tries < 12 ? 'Confirming your payment with Stripe…' : 'Payment is not confirmed yet. If you completed checkout, check again shortly.'}{failed && ` ${failed}`}</span>
      {tries >= 12 && <button type="button" className="small-action" onClick={() => setTries(0)} data-testid="button-recheck-request">Check again</button>}</>
      : <><Sparkles size={17} aria-hidden="true" /><span>{request.state === 'open' ? 'Payment confirmed. Your request is now visible to shoppers.' : stateLabels[request.state] ?? request.state}</span></>}
  </div>;
}

/* ---------- Cards ---------- */
function StateChip({ state }: { state: string }) { return <span className={`rr-chip rr-chip-${state}`} data-testid={`status-request-${state}`}>{stateLabels[state] ?? state}</span>; }
const dateText = (s: string | null) => s ? new Date(s).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const releaseDateText = (s: string) => new Date(`${s}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

function RequestRow({ r, children }: { r: ReleaseRequest; children?: ReactNode }) {
  return <article className="rr-ticket surface" data-testid={`card-request-${r.id}`}>
    <div className="rr-ticket-stub"><span>{offerCategoryLabels[r.category as OfferCategory] ?? r.category}</span><strong>{centsText(r.grossCents)}</strong><small>all-in</small></div>
    <div className="rr-ticket-body">
      <div className="rr-ticket-top"><h3 className="story">{r.title}</h3><StateChip state={r.state} /></div>
      <p className="rr-meta">Item {centsText(r.itemCents)} · Shipping {centsText(r.shippingCents)}{r.paidAt ? ` · Paid ${dateText(r.paidAt)}` : ` · Started ${dateText(r.createdAt)}`}{r.sellerName ? ` · Shopper ${r.sellerName}` : ''}</p>
      {children && <div className="rr-ticket-actions">{children}</div>}
    </div>
  </article>;
}

export function DeclineRequestButton({ r }: { r: ReleaseRequest }) {
  const qc = useQueryClient();
  const decline = useDeclineReleaseRequest();
  const [error, setError] = useState('');
  return <div>
    <button type="button" className="button-quiet rr-small" disabled={decline.isPending}
      data-testid={`button-decline-request-${r.id}`} onClick={() => {
        setError('');
        decline.mutate({id:r.id},{
          onSuccess:()=>{
            qc.setQueryData<ReleaseRequestDashboard>(getGetReleaseRequestsQueryKey(),old=>old?{...old,requests:old.requests.map(request=>request.id===r.id?{...request,declined:true}:request)}:old);
            void qc.invalidateQueries({queryKey:getGetReleaseRequestsQueryKey()});
          },
          onError:e=>{setError(errMessage(e,'Could not decline. Please try again.'));void qc.invalidateQueries({queryKey:getGetReleaseRequestsQueryKey()});},
        });
      }}>{decline.isPending?'Declining…':'Decline request'}</button>
    {error&&<p role="alert" className="form-error">{error}</p>}
  </div>;
}

function AcceptButton({ r, releaseDate }: { r: ReleaseRequest; releaseDate?: string }) {
  const qc = useQueryClient();
  const accept = useAcceptReleaseRequest();
  const [open, setOpen] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [problem, setProblem] = useState<{ msg: string; payout: boolean } | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: getGetReleaseRequestsQueryKey() });
  const go = () => {
    if (accept.isPending) return; setProblem(null);
    accept.mutate({ id: r.id }, {
      onSuccess: updated => {
        qc.setQueryData<ReleaseRequestDashboard>(getGetReleaseRequestsQueryKey(), old => old ? { ...old, requests: old.requests.map(x => x.id === updated.id ? updated : x) } : old);
        refresh(); void qc.invalidateQueries({ queryKey: getGetMarketplaceOrdersQueryKey() }); setOpen(false);
      },
      onError: e => {
        const msg = errMessage(e, errStatus(e) === 409 ? 'Another shopper accepted this request first.' : 'Could not accept. Please try again.');
        setProblem({ msg, payout: errStatus(e) === 409 && /payout|stripe|connect|onboard|setup|set up/i.test(msg) });
        if (errStatus(e) === 409) refresh();
      },
    });
  };
  if (!open) return <button type="button" className="button-gold rr-small" onClick={() => setOpen(true)} data-testid={`button-accept-request-${r.id}`}><HandCoins size={15} aria-hidden="true" />Accept request</button>;
  return <div className="rr-confirm" role="group" aria-label={`Confirm accepting ${r.title}`}>
    <p>Accepting is binding: you agree to buy, pack, and ship this item to the buyer {releaseDate?`by the five-day target after its ${releaseDateText(releaseDate)} release or acceptance, whichever is later`:'by the five-day target after acceptance'}. A missed target does not automatically cancel or refund the order. It becomes a normal order in My orders, and payout is released after delivery.</p>
    <div className="money-row"><span>Your net proceeds after seller fees</span><strong data-testid={`text-net-${r.id}`}>{r.sellerNetCents != null ? centsText(r.sellerNetCents) : 'Shown after acceptance'}</strong></div>
    <label className="confirm-check"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} data-testid={`checkbox-accept-${r.id}`} />I commit to the ship-by target stated above and accept the net proceeds above.</label>
    <div className="rr-ticket-actions">
      <button type="button" className="button-gold rr-small" disabled={!confirmed || accept.isPending} onClick={go} data-testid={`button-confirm-accept-${r.id}`}>{accept.isPending ? 'Accepting…' : 'Confirm and accept'}</button>
      <button type="button" className="button-quiet rr-small" disabled={accept.isPending} onClick={() => { setOpen(false); setConfirmed(false); setProblem(null); }}>Cancel</button>
    </div>
    {problem && <p className="form-error" role="alert" data-testid={`error-accept-${r.id}`}>{problem.msg} {problem.payout ? <Link href="/reseller" className="text-link">Finish payout setup</Link> : <button type="button" className="text-button" onClick={refresh}>Refresh requests</button>}</p>}
  </div>;
}

function RefundButton({ r }: { r: ReleaseRequest }) {
  const qc = useQueryClient();
  const refund = useRefundReleaseRequest();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState('');
  if (!confirm) return <button type="button" className="small-action danger-action" onClick={() => setConfirm(true)} data-testid={`button-refund-request-${r.id}`}><Undo2 size={13} aria-hidden="true" /> Cancel order &amp; refund</button>;
  return <span className="rr-inline-confirm">Cancel this unassigned order and refund the full {centsText(r.grossCents)}? Shoppers will no longer be able to accept it.
    <button type="button" className="small-action danger-action" disabled={refund.isPending} onClick={() => refund.mutate({ id: r.id }, {
      onSuccess: u => { qc.setQueryData<ReleaseRequestDashboard>(getGetReleaseRequestsQueryKey(), old => old ? { ...old, requests: old.requests.map(x => x.id === u.id ? u : x) } : old); void qc.invalidateQueries({ queryKey: getGetReleaseRequestsQueryKey() }); setConfirm(false); },
      onError: e => { setError(errMessage(e, 'Refund failed.')); void qc.invalidateQueries({ queryKey: getGetReleaseRequestsQueryKey() }); },
    })} data-testid={`button-confirm-refund-${r.id}`}>{refund.isPending ? 'Canceling & refunding…' : 'Yes, cancel and refund'}</button>
    <button type="button" className="small-action" disabled={refund.isPending} onClick={() => setConfirm(false)}>Keep order</button>
    {error && <span className="form-error" role="alert">{error}</span>}
  </span>;
}

/* ---------- Owner pricing ---------- */
type ReleaseChoice = { key: string; category: OfferCategory; itemId: string; name: string };
function useReleaseChoices(offers: ReleaseRequestOffer[]): { choices: ReleaseChoice[]; loading: boolean } {
  const { data, isLoading } = useGetReleases({ query: { queryKey: getGetReleasesQueryKey() } });
  const choices = useMemo(() => [...new Map([
    ...(data ?? []).map(b => ({ key: `bucket:${b.id}`, category: 'bucket' as OfferCategory, itemId: b.id, name: b.name })),
    ...upcomingReferenceReleases().map(i => ({ key: `${i.category}:${i.id}`, category: i.category as OfferCategory, itemId: i.id, name: i.name })),
    ...offers.map(o => ({ key: `${o.category}:${o.itemId}`, category: o.category, itemId: o.itemId, name: o.title })),
  ].map(choice => [choice.key, choice])).values()], [data, offers]);
  return { choices, loading: isLoading };
}
const toCents = (v: string) => Math.round(Number(v) * 100);
function OwnerPricing({ offers, initialKey = '' }: { offers: ReleaseRequestOffer[]; initialKey?: string }) {
  const qc = useQueryClient();
  const save = useSaveReleaseRequestOffer();
  const { choices, loading } = useReleaseChoices(offers);
  const [key, setKey] = useState('');
  const [item, setItem] = useState('');
  const [active, setActive] = useState(true);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const pick = (k: string) => {
    setKey(k); setMsg(null);
    const o = offers.find(x => `${x.category}:${x.itemId}` === k);
    setItem(o ? (o.itemCents / 100).toFixed(2) : ''); setActive(o ? o.active : true);
  };
  const initialized = useRef('');
  useEffect(() => {
    if (initialKey && initialized.current !== initialKey && choices.some(c => c.key === initialKey)) {
      initialized.current = initialKey;
      pick(initialKey);
    }
  }, [initialKey, choices, offers]);
  const choice = choices.find(c => c.key === key);
  const itemCents = toCents(item);
  const valid = choice && Number.isFinite(itemCents) && itemCents >= 50 && item !== '';
  const submit = (e: FormEvent) => {
    e.preventDefault(); if (!valid || !choice || save.isPending) return;
    save.mutate({ data: { category: choice.category, itemId: choice.itemId, itemCents, shippingCents: 0, active } }, {
      onSuccess: () => { setMsg({ ok: true, text: `Saved. ${active ? 'Buyers can request it now.' : 'Requests are paused.'}` }); void qc.invalidateQueries({ queryKey: getGetReleaseRequestsQueryKey() }); },
      onError: e2 => setMsg({ ok: false, text: errMessage(e2, 'Could not save this price.') }),
    });
  };
  return <section className="rr-section" aria-labelledby="rr-owner-title">
    <p className="rr-foot">Unassigned paid requests do not expire automatically. Cancel and refund them in the owner order ledger below if you cannot find a shopper or reseller.</p>
    <div className="rr-section-head"><div className="eyebrow">OWNER · PRICE BOARD</div><h2 className="story" id="rr-owner-title">Set request prices</h2><p>Set only the item and shopper sourcing price. EasyPost calculates shipping for the buyer’s ZIP before Stripe collects the complete total.</p></div>
    <form className="rr-panel surface form-stack" onSubmit={submit} data-testid="form-owner-offer">
      <label>New Release<select className="input-night" value={key} onChange={e => pick(e.target.value)} disabled={loading} data-testid="select-offer-release">
        <option value="">{loading ? 'Loading releases…' : 'Choose a release'}</option>
        {(Object.keys(offerCategoryLabels) as OfferCategory[]).map(cat => { const group = choices.filter(c => c.category === cat); return group.length ? <optgroup key={cat} label={offerCategoryLabels[cat]}>{group.map(c => <option key={c.key} value={c.key}>{c.name}</option>)}</optgroup> : null; })}
      </select></label>
      <div className="rr-row">
        <label>Item + shopper amount (USD)<input className="input-night" type="number" min="0.50" step="0.01" value={item} onChange={e => setItem(e.target.value)} required data-testid="input-offer-item" /></label>
        <p className="rr-foot">Shipping is calculated at checkout using EasyPost and the app’s package defaults. No fixed shipping charge is added.</p>
      </div>
      <label className="confirm-check"><input type="checkbox" checked={active} onChange={e => setActive(e.target.checked)} data-testid="checkbox-offer-active" />Active — enable Buy now for members</label>
      {valid && <div className="money-row money-total"><span>Buyer pays</span><strong data-testid="text-offer-total">{centsText(itemCents)} + calculated shipping</strong></div>}
      <button className="button-gold form-submit" type="submit" disabled={!valid || save.isPending} data-testid="button-save-offer">{save.isPending ? 'Saving…' : 'Save price'}</button>
      {msg && <p className={msg.ok ? 'success-message' : 'form-error'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
    </form>
    {offers.length > 0 && <ul className="rr-offer-list" data-testid="list-offers">{offers.map(o => <li key={o.id} className={o.active ? '' : 'rr-paused'}>
      <span><strong>{o.title}</strong><small>{offerCategoryLabels[o.category]} · {o.active ? 'Active' : 'Paused'}</small></span>
      <span className="rr-offer-price">{centsText(o.itemCents)} + shipping</span>
      <button type="button" className="small-action" onClick={() => pick(`${o.category}:${o.itemId}`)} data-testid={`button-edit-offer-${o.id}`}>Edit</button>
    </li>)}</ul>}
  </section>;
}

/* ---------- Page ---------- */
export function ReleaseRequestsPage() {
  const { now } = useContext(Offers);
  const search = useSearch();
  const [, setLocation] = useLocation();
  const params = new URLSearchParams(search);
  const offerId = params.get('offer');
  const targetCategory = params.get('category');
  const targetItem = params.get('item');
  const targetKey = targetCategory && targetItem ? `${targetCategory}:${targetItem}` : '';
  const returned = params.get('request');
  const q = useGetReleaseRequests({ query: { queryKey: getGetReleaseRequestsQueryKey(), ...POLL } });
  const { data: me } = useGetMyProfile({ query: { queryKey: getGetMyProfileQueryKey() } });
  const releasesQuery = useGetReleases({ query: { queryKey: getGetReleasesQueryKey(), refetchInterval: 60_000, refetchOnWindowFocus: 'always' } });
  const futureReleaseDates = useMemo(() => {
    const dates = new Map<string, string>();
    for (const bucket of releasesQuery.data ?? []) {
      if (bucket.releaseDate && isFutureReleaseDate(bucket.releaseDate, now)) dates.set(`bucket:${bucket.id}`, bucket.releaseDate);
    }
    for (const item of upcomingReferenceReleases()) {
      if (item.releaseDate && isFutureReleaseDate(item.releaseDate, now)) dates.set(`${item.category}:${item.id}`, item.releaseDate);
    }
    return dates;
  }, [releasesQuery.data, now]);
  const d = q.data;
  const pendingReturn = returned ? d?.requests.find(r => r.id === returned) : undefined;
  const fastPoll = returned && (!pendingReturn || pendingReturn.state === 'checkout');
  useEffect(() => { if (!fastPoll) return; const t = setInterval(() => void q.refetch(), 6000); return () => clearInterval(t); }, [fastPoll, q]);

  const header = <div className="title-block reveal"><div><div className="eyebrow">SHOPPER REQUESTS</div><h1 className="story">Request a new release</h1><p className="intro-copy">Pay once, all-in. Trusted Disney Shoppers see paid requests, and the first to accept sources and ships it.</p></div>
    <div className="title-action"><div className="collection-header-actions"><Link href="/releases" className="button-quiet" data-testid="link-new-releases">New releases</Link><Link href="/orders" className="button-quiet" data-testid="link-orders">My orders</Link></div></div></div>;
  if (q.isLoading) return <>{header}<div className="loading-grid" aria-label="Loading"><div className="skeleton skeleton-wide" /><div className="skeleton" /><div className="skeleton" /></div></>;
  if (q.isError || !d) return <>{header}<div className="empty-panel"><ShieldCheck size={26} /><h3 className="story">Requests are taking a moment</h3><p>{errMessage(q.error, 'We could not load release requests.')}</p><button className="button-quiet" type="button" onClick={() => void q.refetch()} data-testid="button-retry-requests">Try again</button></div></>;

  const offer = d.offers.find(o => o.active && (offerId ? o.id === offerId : targetKey && `${o.category}:${o.itemId}` === targetKey));
  const offerReleaseDate = offer ? futureReleaseDates.get(`${offer.category}:${offer.itemId}`) : undefined;
  const mine = d.requests.filter(r => r.isMine);
  const opportunities = d.requests.filter(r => !r.isMine && !r.declined && r.state === 'open');
  const myAccepted = d.isShopper ? d.requests.filter(r => !r.isMine && r.state === 'accepted') : [];
  const activeOffers = d.offers.filter(o => o.active);
  const closeOffer = () => setLocation('/release-requests');

  return <div className="rr-page">
    {header}
    {returned && <ReturnVerifier requestId={returned} dashboard={d} />}
    {offerId && !offer && <p className="community-note" role="status" data-testid="text-offer-unavailable">That request offer is no longer available. Choose another active release below.</p>}
    {targetKey && !offer && <div className="rr-panel surface" role="status" data-testid="text-price-pending">
      <h2 className="story">Waiting for the owner’s price</h2>
      <p>The owner must set and enable a selling price for this release before you can place a prepaid order. No order or payment has been created.</p>
      {d.isOwner && <a href="#rr-owner-title" className="button-gold rr-small">Set this release’s price</a>}
    </div>}
    {offer && me?.id && <RequestCheckout key={`${me.id}:${offer.id}`} offer={offer} memberId={me.id} requests={mine} close={closeOffer} preorder={Boolean(offerReleaseDate)} releaseDate={offerReleaseDate} />}

    <section className="rr-section" aria-labelledby="rr-avail-title">
      <div className="rr-section-head"><div className="eyebrow">OPEN FOR REQUESTS</div><h2 className="story" id="rr-avail-title">Releases you can request</h2></div>
      {activeOffers.length ? <div className="rr-offer-grid">{activeOffers.map(o => <article key={o.id} className="rr-offer surface" data-testid={`card-offer-${o.id}`}>
        <span className="eyebrow">{offerCategoryLabels[o.category]}</span><h3 className="story">{o.title}</h3>
        <p className="rr-offer-price">{centsText(o.itemCents)}<small> + shipping calculated before payment</small></p>
        <Link href={`/release-requests?offer=${encodeURIComponent(o.id)}`} className="button-gold rr-small" data-testid={`link-request-offer-${o.id}`}><PackageSearch size={15} aria-hidden="true" />{futureReleaseDates.has(`${o.category}:${o.itemId}`)?'Preorder':'Buy now'}</Link>
      </article>)}</div> : <div className="empty-panel"><div className="empty-icon"><Sparkles size={22} /></div><h3 className="story">No releases open for requests</h3><p>When the owner prices a new release, it appears here and on its catalog card.</p></div>}
    </section>

    <section className="rr-section" aria-labelledby="rr-mine-title">
      <div className="rr-section-head"><div className="eyebrow">YOUR REQUESTS</div><h2 className="story" id="rr-mine-title">Request history</h2></div>
      {mine.length ? <div className="rr-list">{mine.map(r => <RequestRow key={r.id} r={r}>{r.orderId && <Link href="/orders" className="text-link" data-testid={`link-order-${r.id}`}>Track in My orders</Link>}</RequestRow>)}</div>
        : <div className="empty-panel"><p>No requests yet. Paid requests and refunds will appear here.</p></div>}
    </section>

    {d.isShopper && <section className="rr-section" aria-labelledby="rr-shop-title">
      <div className="rr-section-head"><div className="eyebrow">FOR DISNEY SHOPPERS &amp; RESELLERS</div><h2 className="story" id="rr-shop-title">Paid requests waiting</h2><p>The buyer has already paid. The first shopper to accept wins the order. Declining dismisses a request only for you; other shoppers can still accept. Buyer details are shared only after you accept.</p></div>
      {opportunities.length ? <div className="rr-list">{opportunities.map(r => <RequestRow key={r.id} r={r}><AcceptButton r={r} releaseDate={futureReleaseDates.get(`${r.category}:${r.itemId}`)} /><DeclineRequestButton r={r} /></RequestRow>)}</div>
        : <div className="empty-panel"><p>No open requests right now. This list refreshes on its own.</p></div>}
      {myAccepted.length > 0 && <div className="rr-list">{myAccepted.map(r => <RequestRow key={r.id} r={r}><Link href="/orders" className="text-link">Fulfill in My orders</Link></RequestRow>)}</div>}
      <p className="rr-foot">Payouts require completed Stripe payout setup on your <Link href="/reseller" className="text-link">reseller dashboard</Link>.</p>
    </section>}

    {d.isOwner && <>
      <OwnerPricing offers={d.offers} initialKey={targetKey} />
      <section className="rr-section" aria-labelledby="rr-all-title">
        <div className="rr-section-head"><div className="eyebrow">OWNER · RELEASE ORDERS &amp; REFUNDS</div><h2 className="story" id="rr-all-title">Owner order ledger</h2><p>Cancel any unassigned paid order and refund the full amount if you cannot find a shopper or reseller. Orders do not expire automatically. Accepted orders continue through My orders.</p></div>
        {d.requests.length ? <div className="rr-list">{d.requests.map(r => <RequestRow key={r.id} r={r}>{(r.state === 'open' || r.state === 'refund_failed') && <RefundButton r={r} />}</RequestRow>)}</div>
          : <div className="empty-panel"><p>No requests have been placed.</p></div>}
      </section>
    </>}
  </div>;
}

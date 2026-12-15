import { useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, LoaderCircle, Printer, RefreshCw, Tag } from 'lucide-react';
import {
  useQuoteOrderLabel, useBuyOrderLabel, getGetMarketplaceOrdersQueryKey, getGetSellerPayoutsQueryKey, getGetAdminStatsQueryKey,
} from '@workspace/api-client-react';
import type { MarketplaceOrder, MarketplaceLabelQuote } from '@workspace/api-client-react';
import { apiFailure } from '@/components/CollectorProfileGate';
import { centsLabel } from '@/lib/marketplaceMoney';

const errText = (e: unknown, fallback: string) => apiFailure(e).data?.error ?? fallback;

export const DEFAULT_PARCEL = { weightOz: 64, length: 14, width: 12, height: 12 };
export const POSTAGE_COPY = 'Postage is billed to the platform EasyPost account and deducted from your seller payout. The buyer is not charged anything extra. Use accurate package measurements; carriers may apply adjustments.';

export function revisedNet(netBeforePostageCents: number, rateCents: number) { return netBeforePostageCents - rateCents; }
export function canPurchase(quote: { netBeforePostageCents: number } | null, rate: { cents: number } | undefined) {
  return !!quote && !!rate && revisedNet(quote.netBeforePostageCents, rate.cents) >= 0;
}
export function labelPhase(order: Pick<MarketplaceOrder, 'state' | 'labelState' | 'labelUrl'>): 'none' | 'available' | 'uncertain' | 'purchased' {
  if (order.labelState === 'purchased' && order.labelUrl) return 'purchased';
  if (order.labelState === 'buying' || order.labelState === 'review') return 'uncertain';
  if (order.state === 'paid') return 'available';
  return 'none';
}

type Addr = { name: string; line1: string; line2: string; city: string; state: string; postalCode: string };
const emptyAddr: Addr = { name: '', line1: '', line2: '', city: '', state: '', postalCode: '' };

export function ShippingLabelPanel({ order, isOwner, onUseTracking }: { order: MarketplaceOrder; isOwner: boolean; onUseTracking?: () => void }) {
  const qc = useQueryClient();
  const quoteM = useQuoteOrderLabel();
  const buyM = useBuyOrderLabel();
  const [open, setOpen] = useState(false);
  const [addr, setAddr] = useState<Addr>(emptyAddr);
  const p0 = order.labelParcel ?? DEFAULT_PARCEL;
  const [parcel, setParcel] = useState({ weightOz: String(p0.weightOz), length: String(p0.length), width: String(p0.width), height: String(p0.height) });
  const [q, setQ] = useState<MarketplaceLabelQuote | null>(null);
  const [rateId, setRateId] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState('');
  const phase = labelPhase(order);
  const id = order.id;

  const refresh = () => {
    for (const queryKey of [getGetMarketplaceOrdersQueryKey(), getGetSellerPayoutsQueryKey(), getGetAdminStatsQueryKey()]) void qc.invalidateQueries({ queryKey });
  };

  const getQuotes = (e: FormEvent) => {
    e.preventDefault(); setError('');
    const a = { ...addr, name: addr.name.trim(), line1: addr.line1.trim(), city: addr.city.trim(), state: addr.state.trim().toUpperCase(), postalCode: addr.postalCode.trim() };
    if (!a.name || !a.line1 || !a.city || !a.state || !a.postalCode) { setError('Complete your name, street, city, state and ZIP for the return address.'); return; }
    if (!/^[A-Z]{2}$/.test(a.state)) { setError('Use the 2-letter state code, for example CA.'); return; }
    if (!/^\d{5}(-\d{4})?$/.test(a.postalCode)) { setError('Enter a valid US ZIP code.'); return; }
    const nums = { weightOz: Number(parcel.weightOz), length: Number(parcel.length), width: Number(parcel.width), height: Number(parcel.height) };
    if (!(nums.weightOz >= 1 && nums.weightOz <= 1120)) { setError('Weight must be between 1 and 1120 ounces.'); return; }
    if (![nums.length, nums.width, nums.height].every(n => n >= 1 && n <= 48)) { setError('Each dimension must be between 1 and 48 inches.'); return; }
    setQ(null); setRateId(''); setConfirming(false);
    quoteM.mutate({ id, data: { fromAddress: { name: a.name, line1: a.line1, ...(addr.line2.trim() ? { line2: addr.line2.trim() } : {}), city: a.city, state: a.state, postalCode: a.postalCode, country: 'US' }, parcel: nums } }, {
      onSuccess: r => { setQ(r); if (!r.rates.length) setError('No postage options were returned for this package. Check the address and size, then try again.'); },
      onError: err => setError(errText(err, 'Postage options could not be loaded. Please try again.')),
    });
  };

  const buy = (shipmentId: string, rid: string) => {
    setError('');
    buyM.mutate({ id, data: { shipmentId, rateId: rid } }, {
      onSuccess: () => { setOpen(false); setQ(null); setConfirming(false); },
      onError: err => setError(errText(err, 'The label outcome is not confirmed yet. Use Check label status before trying anything else.')),
      onSettled: refresh,
    });
  };

  const rate = q?.rates.find(r => r.id === rateId);
  const net = q && rate ? revisedNet(q.netBeforePostageCents, rate.cents) : null;
  const field = (k: keyof Addr, label: string, extra: Record<string, unknown> = {}) =>
    <label>{label}<input className="input-night" value={addr[k]} onChange={e => setAddr({ ...addr, [k]: e.target.value })} data-testid={`input-label-${k}-${id}`} {...extra} /></label>;
  const pField = (k: keyof typeof parcel, label: string) =>
    <label>{label}<input className="input-night" type="number" inputMode="decimal" min={1} step="0.1" value={parcel[k]} onChange={e => setParcel({ ...parcel, [k]: e.target.value })} data-testid={`input-parcel-${k}-${id}`} /></label>;

  return <section className="label-panel" aria-label="Shipping label" data-testid={`panel-label-${id}`}>
    {phase === 'purchased' && <>
      <p className="order-meta"><Tag size={14} /> Shipping label purchased{order.labelPurchasedAt ? ` ${new Date(order.labelPurchasedAt).toLocaleDateString()}` : ''} · postage {centsLabel(order.postageCents ?? 0)} deducted from seller payout</p>
      <div className="order-actions">
        <a className="button-gold" href={order.labelUrl ?? undefined} target="_blank" rel="noopener noreferrer" data-testid={`link-label-${id}`}><Printer size={14} /> Print / Download label</a>
        {order.state === 'paid' && onUseTracking && <button type="button" className="button-quiet" onClick={onUseTracking} data-testid={`button-label-tracking-${id}`}>Mark shipped with label tracking</button>}
      </div>
      {order.state === 'paid' && <p className="order-meta">Buying a label does not mark the order shipped. Drop off the package, then use Mark shipped — tracking is prefilled.</p>}
      {isOwner && <p className="market-warning"><AlertTriangle size={15} /> Refunding the order does not refund postage. Request an unused-label refund separately in EasyPost.</p>}
    </>}
    {phase === 'uncertain' && <>
      <p className="market-warning" role="status"><AlertTriangle size={15} /> The label purchase outcome is uncertain{order.labelMessage ? `: ${order.labelMessage}` : '.'} Do not buy postage elsewhere until you check its status.</p>
      <button type="button" className="button-quiet" disabled={buyM.isPending || !order.labelShipmentId || !order.labelRateId} onClick={() => order.labelShipmentId && order.labelRateId && buy(order.labelShipmentId, order.labelRateId)} data-testid={`button-label-status-${id}`}>
        {buyM.isPending ? <LoaderCircle size={14} className="spin" /> : <RefreshCw size={14} />} {buyM.isPending ? 'Checking…' : 'Check label status'}
      </button>
    </>}
    {phase === 'available' && !open && <button type="button" className="button-gold" onClick={() => { setOpen(true); setError(''); }} data-testid={`button-open-label-${id}`}><Tag size={14} /> Buy &amp; Print Shipping Label</button>}
    {phase === 'available' && open && <div className="label-flow">
      <p className="order-meta">{POSTAGE_COPY}</p>
      <form className="ship-form label-form" onSubmit={getQuotes}>
        <fieldset><legend>Return (sender) address</legend>
          <p className="order-meta">For reassigned orders, enter the current seller’s actual return address and ZIP; it may differ from the original listing.</p>
          {field('name', 'Full name', { autoComplete: 'name', maxLength: 100 })}
          {field('line1', 'Street address', { autoComplete: 'address-line1', maxLength: 200 })}
          {field('line2', 'Apt, suite (optional)', { autoComplete: 'address-line2', maxLength: 200 })}
          <div className="label-row">{field('city', 'City', { autoComplete: 'address-level2', maxLength: 100 })}{field('state', 'State', { autoComplete: 'address-level1', maxLength: 2 })}{field('postalCode', 'ZIP', { autoComplete: 'postal-code', inputMode: 'numeric', maxLength: 10 })}</div>
        </fieldset>
        <fieldset><legend>Packed package (actual)</legend>
          <div className="label-row">{pField('weightOz', 'Weight (oz)')}{pField('length', 'Length (in)')}{pField('width', 'Width (in)')}{pField('height', 'Height (in)')}</div>
        </fieldset>
        <div className="order-actions">
          <button className="button-gold" disabled={quoteM.isPending || buyM.isPending} data-testid={`button-label-quote-${id}`}>{quoteM.isPending ? 'Fetching postage…' : q ? 'Refresh postage options' : 'Get postage options'}</button>
          <button type="button" className="button-quiet" onClick={() => { setOpen(false); setQ(null); setConfirming(false); setError(''); }}>Cancel</button>
        </div>
      </form>
      {q && q.testMode && <p className="market-warning" data-testid={`warning-label-test-${id}`}><AlertTriangle size={15} /> Test mode: labels are samples and are NOT mailable. Do not ship with them.</p>}
      {q && q.rates.length > 0 && <fieldset className="label-rates"><legend>Choose a service</legend>
        {q.rates.map(r => <label key={r.id} className={`label-rate${r.id === rateId ? ' is-selected' : ''}`}>
          <input type="radio" name={`rate-${id}`} value={r.id} checked={r.id === rateId} onChange={() => { setRateId(r.id); setConfirming(false); }} data-testid={`radio-rate-${r.id}`} />
          <span>{r.carrier} {r.service}{r.deliveryDays != null ? ` · ${r.deliveryDays} day${r.deliveryDays === 1 ? '' : 's'}` : ''}</span><strong>{centsLabel(r.cents)}</strong>
        </label>)}
      </fieldset>}
      {q && rate && net != null && <div className="money-grid label-summary" data-testid={`summary-label-${id}`}>
        <span>Shipping collected from buyer {centsLabel(q.shippingCollectedCents)}</span>
        <span>Postage deduction −{centsLabel(rate.cents)}</span>
        <span>Net before postage {centsLabel(q.netBeforePostageCents)}</span>
        <strong>Revised seller net {centsLabel(net)}</strong>
      </div>}
      {q && rate && net != null && net < 0 && <p className="form-error">This postage exceeds your remaining payout. Choose a cheaper service or ship with your own postage.</p>}
      {q && rate && !confirming && <button type="button" className="button-gold" disabled={!canPurchase(q, rate)} onClick={() => setConfirming(true)} data-testid={`button-label-review-${id}`}>Review purchase</button>}
      {q && rate && confirming && <div className="label-confirm" role="alertdialog" aria-label="Confirm label purchase">
        <p>Buy a {rate.carrier} {rate.service} label for <strong>{centsLabel(rate.cents)}</strong>? This postage is deducted from your payout, leaving <strong>{centsLabel(net ?? 0)}</strong>. Labels cannot be undone here; unused labels are refunded only through EasyPost.</p>
        <div className="order-actions">
          <button type="button" className="button-gold" disabled={!canPurchase(q, rate) || buyM.isPending} onClick={() => buy(q.shipmentId, rate.id)} data-testid={`button-label-buy-${id}`}>{buyM.isPending ? 'Purchasing…' : `Confirm & buy for ${centsLabel(rate.cents)}`}</button>
          <button type="button" className="button-quiet" disabled={buyM.isPending} onClick={() => setConfirming(false)}>Back</button>
        </div>
      </div>}
    </div>}
    {phase === 'available' && <p className="order-meta">Using your own postage? Mark shipped below with your carrier and tracking number.</p>}
    {order.labelMessage && phase !== 'uncertain' && phase !== 'purchased' && <p className="market-warning" role="status" data-testid={`text-label-message-${id}`}>{order.labelMessage} You can review the order or arrange postage separately.</p>}
    {error && <p className="form-error" role="alert">{error}</p>}
  </section>;
}

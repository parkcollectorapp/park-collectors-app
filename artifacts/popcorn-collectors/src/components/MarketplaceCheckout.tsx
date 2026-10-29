import { useState, type FormEvent } from 'react';
import { useCheckoutListing, useQuoteListingShipping, type Listing, type MarketplaceDeliveryAddress, type MarketplaceShippingQuote } from '@workspace/api-client-react';
import { apiFailure } from './CollectorProfileGate';
import { centsLabel } from '@/lib/marketplaceMoney';
import { BUYER_SHIPPING_POLICY } from '@/lib/shippingPolicy';

export function MarketplaceCheckout({ listing, close }: { listing: Listing; close: () => void }) {
  const [address, setAddress] = useState<MarketplaceDeliveryAddress>({ name: '', line1: '', line2: '', city: '', state: '', postalCode: '', country: 'US' });
  const [shipping, setShipping] = useState<MarketplaceShippingQuote | null>(null);
  const [error, setError] = useState('');
  const rate = useQuoteListingShipping(), checkout = useCheckoutListing();
  const busy = rate.isPending || checkout.isPending;
  const update = (key: keyof MarketplaceDeliveryAddress, value: string) => {
    setAddress(current => ({ ...current, [key]: value }));
    setShipping(null);
    setError('');
  };
  const failure = (e: unknown) => setError(apiFailure(e).data?.error ?? 'Could not complete this step. Please try again.');
  const calculate = (e: FormEvent) => {
    e.preventDefault(); setError('');
    rate.mutate({ id: listing.id, data: { postalCode: address.postalCode, country: 'US' } }, {
      onSuccess: setShipping, onError: failure,
    });
  };
  const pay = () => {
    if (!shipping) return;
    if (Date.parse(shipping.expiresAt) <= Date.now()) { setShipping(null); setError('Your quote expired. Calculate shipping again.'); return; }
    setError('');
    checkout.mutate({ id: listing.id, data: { quoteToken: shipping.quoteToken, address } }, {
      onSuccess: result => window.location.assign(result.url), onError: failure,
    });
  };
  return <div className="modal-backdrop" role="presentation">
    <section className="modal surface" role="dialog" aria-modal="true" aria-labelledby="shipping-title">
      <div className="modal-head"><div><div className="eyebrow">REVIEW YOUR PURCHASE</div><h2 className="story" id="shipping-title">Delivery &amp; shipping</h2></div>
        <button type="button" className="button-quiet" onClick={close} disabled={busy}>Close</button></div>
      <p>{listing.bucketName} · US delivery only. Shipping is calculated before you pay.</p>
      <p className="order-meta" data-testid="text-buyer-ship-policy">{BUYER_SHIPPING_POLICY}</p>
      <form className="form-stack" onSubmit={calculate}>
        <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0 }} className="form-stack">
          <label>Recipient name<input className="input-night" required maxLength={200} autoComplete="shipping name" value={address.name} onChange={e => update('name', e.target.value)} /></label>
          <label>Street address<input className="input-night" required maxLength={200} autoComplete="shipping address-line1" value={address.line1} onChange={e => update('line1', e.target.value)} /></label>
          <label>Apartment / suite (optional)<input className="input-night" maxLength={200} autoComplete="shipping address-line2" value={address.line2} onChange={e => update('line2', e.target.value)} /></label>
          <label>City<input className="input-night" required maxLength={200} autoComplete="shipping address-level2" value={address.city} onChange={e => update('city', e.target.value)} /></label>
          <label>State (two-letter code)<input className="input-night" required maxLength={2} pattern="[A-Za-z]{2}" autoComplete="shipping address-level1" value={address.state} onChange={e => update('state', e.target.value)} /></label>
          <label>Delivery ZIP / postal code<input className="input-night" required inputMode="numeric" maxLength={10} pattern="[0-9]{5}(-[0-9]{4})?" autoComplete="shipping postal-code" value={address.postalCode} onChange={e => update('postalCode', e.target.value)} data-testid="input-delivery-zip" /></label>
          <button className="button-quiet" type="submit">{rate.isPending ? 'Calculating…' : 'Calculate shipping'}</button>
        </fieldset>
      </form>
      {shipping && <div className="listing-fee-preview" data-testid="shipping-review">
        <div className="money-row"><span>Item price</span><strong>{centsLabel(shipping.itemCents)}</strong></div>
        <div className="money-row"><span>Shipping{shipping.estimated ? ' (estimated)' : ''}</span><strong>{centsLabel(shipping.shippingCents)}</strong></div>
        <p>{shipping.label}{shipping.estimated && ' — calculated from package weight, dimensions and approximate ZIP distance; not a carrier-guaranteed rate.'}{shipping.testRate && ' — sandbox rate for testing only, not a live postage quote.'}</p>
        <div className="money-row money-total"><span>Buyer total</span><strong>{centsLabel(shipping.grossCents)}</strong></div>
        <p>Delivery to {address.postalCode}. To change the destination, edit the address and calculate shipping again.</p>
        <button type="button" className="button-gold" disabled={busy} onClick={pay} data-testid="button-confirm-checkout">
          {checkout.isPending ? 'Opening Stripe…' : `Continue to payment · ${centsLabel(shipping.grossCents)}`}
        </button>
      </div>}
      {error && <p className="form-error" role="alert">{error}</p>}
    </section>
  </div>;
}

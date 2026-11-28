import { useState } from 'react';
import { SELLER_BUNDLE_COPY } from '@/lib/marketplaceBundle';
import type { ListingInput } from '@workspace/api-client-react';
import { centsLabel, quote } from '@/lib/marketplaceMoney';
import { FEE_COPY, FUNDS_COPY } from './Marketplace';
import { CANCELLATION_FORMULA, SELLER_SHIPPING_POLICY, cancellationPreview } from '@/lib/shippingPolicy';

export function ListingSaleFields({ form, setForm }: { form: ListingInput; setForm: (form: ListingInput) => void }) {
  const [priceInput, setPriceInput] = useState(() => form.price > 0 ? String(form.price) : '');
  const [quantityInput, setQuantityInput] = useState(() => form.price > 0 ? String(form.quantityAvailable ?? 1) : '');
  const exampleShipping = 15;
  const amounts = quote(form.price || 0, exampleShipping, form);
  const cancelPreview = cancellationPreview(amounts.itemCents, amounts.shippingCents);
  const supportsSets = form.productCategory === 'pin' || form.productCategory === 'medallion';
  return <>
    {supportsSets && <label>Sold as<select className="input-night" value={form.saleUnit ?? 'single'} onChange={e => {
      const saleUnit = e.target.value as 'single' | 'set';
      setForm({ ...form, saleUnit, itemCount: saleUnit === 'single' ? 1 : form.productCategory === 'medallion' ? 4 : 2 });
    }}><option value="single">Single {form.productCategory === 'pin' ? 'Pin' : 'Medallion'} — $1 platform fee</option>
      <option value="set">{form.productCategory === 'pin' ? 'Pin set' : 'Set of 4 Medallions'} — $5 platform fee</option>
    </select></label>}
    {form.saleUnit === 'set' && form.productCategory === 'pin' && <label>Pins in this set<input className="input-night" type="number" min="2" max="1000" step="1" required value={form.itemCount ?? 2}
      onChange={e => setForm({ ...form, itemCount: Math.max(2, Math.min(1000, Math.trunc(Number(e.target.value) || 2))) })} /></label>}
    {form.saleUnit === 'set' && form.productCategory === 'medallion' && <p>This listing contains 4 Medallions.</p>}
    <label>Quantity available<input className="input-night" type="number" min="1" max="1000" step="1" required value={quantityInput}
      onChange={e => {
        const value = e.target.value;
        setQuantityInput(value);
        setForm({ ...form, quantityAvailable: value === '' ? 0 : Math.max(1, Math.min(1000, Math.trunc(Number(value) || 0))) });
      }} data-testid="input-quantity-available" />
      <small className="order-meta">How many identical {form.saleUnit === 'set' ? 'sets' : 'units'} you have in stock (1-1000).{form.saleUnit === 'set' ? ' This is separate from the number of pieces in each set.' : ''}</small></label>
    <label className="confirm-check"><input type="checkbox" checked={form.bundleEligible !== false} onChange={e => setForm({ ...form, bundleEligible: e.target.checked })} data-testid="checkbox-bundle-eligible" />
      <span>Eligible for bundling. Buyers can combine this with your other listings, or buy more than one, in a single shipment.</span></label>
    <label>{(form.quantityAvailable ?? 1) > 1 ? 'Unit price in USD (each)' : 'Item price in USD'}<input className="input-night" type="number" min="0.50" step="0.01" required value={priceInput}
      onChange={e => {
        const value = e.target.value;
        setPriceInput(value);
        setForm({ ...form, price: value === '' ? 0 : Number(value) });
      }} data-testid="input-price" /></label>
    <label>Ship-from ZIP (private)<input className="input-night" required inputMode="numeric" pattern="[0-9]{5}(-[0-9]{4})?"
      maxLength={10} value={form.sellerZip ?? ''} onChange={e => setForm({ ...form, sellerZip: e.target.value || null })} data-testid="input-seller-zip" /></label>
    <label>Boxed package weight in ounces (optional)<input className="input-night" type="number" min="1" max="1120" step="0.01"
      value={form.packageWeightOz ?? ''} placeholder="Use the default protective-box package"
      onChange={e => setForm({ ...form, packageWeightOz: e.target.value ? Number(e.target.value) : null })} data-testid="input-package-weight" /></label>
    <div className="listing-fee-preview" data-testid="text-fee-preview">
      <strong>Before you list: {FEE_COPY}</strong>
      <span>Shipping is calculated from the buyer’s delivery ZIP and package profile at checkout—not a seller-set fixed charge.</span>
      <strong>Example only, using $15.00 shipping:</strong>
      <span>Item {centsLabel(amounts.itemCents)} + shipping {centsLabel(amounts.shippingCents)} = buyer total {centsLabel(amounts.grossCents)}</span>
      <span>Platform fee {centsLabel(amounts.platformFeeCents)} · processing {centsLabel(amounts.processingFeeCents)} · your net {centsLabel(amounts.netCents)}</span>
      <span>Actual payout depends on the shipping collected. {FUNDS_COPY}</span>
      <span data-testid="text-bundle-fee-savings">{SELLER_BUNDLE_COPY}</span>
      <strong data-testid="text-shipping-policy">Shipping expectation: {SELLER_SHIPPING_POLICY}</strong>
      {cancelPreview && <span data-testid="text-cancel-preview">Estimated fee if the owner manually cancels and fully refunds an unshipped order, using the example $15.00-shipping total of {centsLabel(amounts.grossCents)}: {centsLabel(cancelPreview.feeCents)} ({CANCELLATION_FORMULA}). The actual fee uses the real buyer total, including shipping collected.</span>}
      <span className="market-warning">Buyers cannot check out until your Stripe payout account is ready.</span>
    </div>
  </>;
}

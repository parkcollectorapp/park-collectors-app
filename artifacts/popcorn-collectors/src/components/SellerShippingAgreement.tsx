import { useId } from 'react';
import { SHIP_DAYS, SELLER_SHIPPING_POLICY } from '@/lib/shippingPolicy';

export function needsShippingAcknowledgment(type: string, accepted: boolean) {
  return type !== 'trade' && !accepted;
}

export function SellerShippingAgreement({ accepted, onChange }: {
  accepted: boolean;
  onChange: (accepted: boolean) => void;
}) {
  const id = useId();
  return <section className="listing-fee-preview" aria-labelledby={`${id}-title`} data-testid="seller-shipping-agreement">
    <strong id={`${id}-title`}>Before you list: ship-by target is {SHIP_DAYS} days after payment</strong>
    <p>{SELLER_SHIPPING_POLICY}</p>
    <label htmlFor={id} style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
      <input id={id} type="checkbox" required checked={accepted} onChange={event => onChange(event.target.checked)}
        data-testid="checkbox-seller-shipping-agreement" style={{ marginTop: '0.25rem', flexShrink: 0 }} />
       <span>I understand the {SHIP_DAYS}-day ship-by target. A late order is not automatically canceled or refunded, but the owner may manually cancel and refund an unshipped order; the seller cancellation fee may then be deducted from future payouts.</span>
    </label>
  </section>;
}

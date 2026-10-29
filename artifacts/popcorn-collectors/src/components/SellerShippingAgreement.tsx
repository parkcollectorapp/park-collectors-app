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
    <strong id={`${id}-title`}>Before you list: ship within {SHIP_DAYS} days of payment</strong>
    <p>{SELLER_SHIPPING_POLICY}</p>
    <label htmlFor={id} style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
      <input id={id} type="checkbox" required checked={accepted} onChange={event => onChange(event.target.checked)}
        data-testid="checkbox-seller-shipping-agreement" style={{ marginTop: '0.25rem', flexShrink: 0 }} />
      <span>I understand I must ship within {SHIP_DAYS} days of verified payment, and I accept the cancellation fee deducted from future payouts if I do not.</span>
    </label>
  </section>;
}

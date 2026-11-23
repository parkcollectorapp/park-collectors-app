import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SellerShippingAgreement, needsShippingAcknowledgment } from './SellerShippingAgreement';

afterEach(cleanup);

describe('pre-listing shipping acknowledgment', () => {
  it('discloses the ship-by target, no automatic refund, and manual cancellation fees', () => {
    render(<SellerShippingAgreement accepted={false} onChange={() => {}} />);
    const text = screen.getByTestId('seller-shipping-agreement').textContent;
    for (const copy of ['5 days', '120 hours', 'verified payment', 'not automatically canceled or refunded', 'full buyer refund', '$5.00', '2.99%', '$0.30', 'future marketplace payouts', 'label does not count']) {
      expect(text).toContain(copy);
    }
    expect((screen.getByRole('checkbox') as HTMLInputElement).required).toBe(true);
  });

  it('blocks submission until explicitly checked, and blocks it again if unchecked', () => {
    function Form() {
      const [accepted, setAccepted] = useState(false);
      return <form><SellerShippingAgreement accepted={accepted} onChange={setAccepted} />
        <button disabled={needsShippingAcknowledgment('sale', accepted)}>Submit for approval</button></form>;
    }
    render(<Form />);
    const checkbox = screen.getByRole('checkbox') as HTMLInputElement;
    const submit = screen.getByRole('button') as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    expect(checkbox.checkValidity()).toBe(false);
    fireEvent.click(checkbox);
    expect(submit.disabled).toBe(false);
    expect(checkbox.checkValidity()).toBe(true);
    fireEvent.click(checkbox);
    expect(submit.disabled).toBe(true);
  });

  it('requires sale and sale-or-trade acknowledgment, but not a trade-only checkout policy', () => {
    expect(needsShippingAcknowledgment('sale', false)).toBe(true);
    expect(needsShippingAcknowledgment('both', false)).toBe(true);
    expect(needsShippingAcknowledgment('both', true)).toBe(false);
    expect(needsShippingAcknowledgment('trade', false)).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import type { MarketplaceOrder } from '@workspace/api-client-react';
import { BUYER_SHIPPING_POLICY, SELLER_SHIPPING_POLICY, cancellationPreview, cancellationStatus, deadlineInfo, payoutNote, sellerMoneyLines, shipmentBlocked } from './shippingPolicy';

const now = Date.parse('2025-03-10T12:00:00Z');
const base = { id: 'o1', state: 'paid', shipBy: null, shippedAt: null, cancellationReason: null, netCents: 1895, cancellationFeeCents: 0, cancellationFeeRecoveredCents: 0, payoutDeductionCents: 0, actualPayoutCents: null } as unknown as MarketplaceOrder;
const o = (p: Partial<MarketplaceOrder>) => ({ ...base, ...p }) as MarketplaceOrder;

describe('shipping deadline policy', () => {
  it('explains that five days is a target, not an automatic refund rule', () => {
    expect(BUYER_SHIPPING_POLICY).toMatch(/5 days/);
    expect(BUYER_SHIPPING_POLICY).toMatch(/does not automatically cancel or refund/);
    expect(BUYER_SHIPPING_POLICY).not.toMatch(/\$|fee/i);
    expect(SELLER_SHIPPING_POLICY).toMatch(/not an automatic cancellation or refund/);
    expect(SELLER_SHIPPING_POLICY).toContain('$5.00 + 2.99% of the original buyer total + $0.30');
    expect(SELLER_SHIPPING_POLICY).not.toContain('5%');
  });
  it('buyers never get seller money lines', () => {
    const r = o({ state: 'refunded', cancellationReason: 'missed', cancellationFeeCents: 605, actualPayoutCents: 0 });
    expect(sellerMoneyLines(r, false)).toEqual([]);
    expect(sellerMoneyLines(r, true).map(l => l.testId)).toEqual(['cancel-fee', 'cancel-recovered']);
  });
  it('legacy orders have no fabricated deadline', () => {
    expect(deadlineInfo(base, now)).toEqual({ kind: 'legacy' });
    expect(shipmentBlocked(base)).toBe(false);
    expect(cancellationStatus(base, now)).toBe('none');
  });
  it('late orders stay active and shippable unless cancellation review is in progress', () => {
    expect(deadlineInfo(o({ shipBy: '2025-03-11T12:00:00Z' }), now).kind).toBe('open');
    const late = o({ shipBy: '2025-03-09T12:00:00Z' });
    expect(shipmentBlocked(late)).toBe(false);
    expect(cancellationStatus(late, now)).toBe('late');
    expect(shipmentBlocked(o({ cancellationReason: 'x', shipBy: '2025-03-11T12:00:00Z' }))).toBe(true);
  });
  it('pending refund is not refunded, fee only shown when confirmed', () => {
    const pending = o({ state: 'refund_pending', cancellationReason: 'missed', cancellationFeeCents: 605 });
    expect(cancellationStatus(pending, now)).toBe('refund_pending');
    expect(sellerMoneyLines(pending, true)).toEqual([]);
    expect(cancellationStatus(o({ state: 'refunded', cancellationReason: 'missed' }), now)).toBe('refunded');
  });
  it('zero payout and partial carry-forward never claim release early', () => {
    const zero = o({ state: 'delivered', payoutDeductionCents: 1895, actualPayoutCents: 0 });
    expect(payoutNote({ ...zero, state: 'released' } as MarketplaceOrder)).toMatch(/was fully applied/);
    expect(payoutNote(zero)).toMatch(/will be fully applied/);
    const partial = o({ state: 'delivered', payoutDeductionCents: 500, actualPayoutCents: 1395 });
    const lines = sellerMoneyLines(partial, true);
    expect(lines.find(l => l.testId === 'actual-payout')).toMatchObject({ label: 'Expected payout (not yet released)', cents: 1395 });
    expect(lines.find(l => l.testId === 'payout-deduction')?.cents).toBe(-500);
    expect(payoutNote(partial)).toMatch(/not released/);
    expect(sellerMoneyLines(o({ ...partial, state: 'released' }), true).find(l => l.strong)?.label).toBe('Payout released');
  });
  it('zero payout without deduction blames fees/postage, not cancellation', () => {
    expect(payoutNote(o({ state: 'delivered', actualPayoutCents: 0, payoutDeductionCents: 0 }))).toMatch(/No proceeds remain after fees and postage/);
  });
  it('no payout line or note for refunded/canceled/refund_pending/disputed, fee assessed kept', () => {
    for (const state of ['refunded', 'canceled', 'refund_pending', 'disputed']) {
      const r = o({ state, actualPayoutCents: 1395, payoutDeductionCents: 500, cancellationReason: 'missed', cancellationFeeCents: 605, cancellationFeeRecoveredCents: 605 });
      expect(payoutNote(r)).toBeNull();
      expect(sellerMoneyLines(r, true).some(l => l.testId === 'actual-payout' || l.testId === 'payout-deduction')).toBe(false);
    }
    const lines = sellerMoneyLines(o({ state: 'refunded', cancellationReason: 'm', cancellationFeeCents: 605, cancellationFeeRecoveredCents: 605 }), true);
    expect(lines.map(l => l.label)).toEqual(['Cancellation fee assessed', 'Cancellation fee recovered so far']);
  });
  it('previews fee only when shipping known', () => {
    expect(cancellationPreview(2000, null)).toBeNull();
    expect(cancellationPreview(2000, 500)?.feeCents).toBe(500 + 75 + 30);
  });
});

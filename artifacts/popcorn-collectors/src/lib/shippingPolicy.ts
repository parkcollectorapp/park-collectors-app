import { SHIPPING_DEADLINE_POLICY, cancellationFeeCents } from '@workspace/api-zod/marketplace-policy';
import type { MarketplaceOrder } from '@workspace/api-client-react';
import { centsLabel } from './marketplaceMoney';

export const SHIP_DAYS = SHIPPING_DEADLINE_POLICY.hours / 24;
const P = SHIPPING_DEADLINE_POLICY;
export const CANCELLATION_FORMULA = `${centsLabel(P.cancellationFlatCents)} + ${(P.processingBasisPoints / 100).toFixed(2)}% of the original buyer total + ${centsLabel(P.processingFixedCents)}`;

export const SELLER_SHIPPING_POLICY = `Please ship within ${SHIP_DAYS} days (${P.hours} hours) of verified payment. This is a target, not an automatic cancellation or refund: a late order remains active and can still be shipped. Contact the owner if shipment is delayed. If the owner manually cancels an unshipped paid order and Stripe confirms a full buyer refund, the seller cancellation fee is ${CANCELLATION_FORMULA}, deducted from future marketplace payouts; any remainder carries forward. Creating a shipping label does not count as shipment.`;
export const BUYER_SHIPPING_POLICY = `The seller is asked to ship within ${SHIP_DAYS} days of verified payment. A missed ship-by target does not automatically cancel or refund your order. The order stays active; contact the owner if shipment is delayed.`;

/** Preview of the cancellation fee for a buyer total. Returns null if the total is unknown (shipping required but not known). */
export function cancellationPreview(itemCents: number, shippingCents: number | null): { feeCents: number; estimated: boolean } | null {
  if (shippingCents === null) return null;
  return { feeCents: cancellationFeeCents(itemCents + shippingCents), estimated: true };
}

export type DeadlineInfo = { kind: 'legacy' } | { kind: 'open'; shipBy: Date; msLeft: number } | { kind: 'passed'; shipBy: Date } | { kind: 'met'; shipBy: Date };

/** Legacy orders have shipBy null: never fabricate a deadline. */
export function deadlineInfo(order: Pick<MarketplaceOrder, 'shipBy' | 'state' | 'shippedAt'>, now = Date.now()): DeadlineInfo {
  if (!order.shipBy) return { kind: 'legacy' };
  const shipBy = new Date(order.shipBy);
  if (order.shippedAt || ['shipped', 'delivered', 'released'].includes(order.state)) return { kind: 'met', shipBy };
  const msLeft = shipBy.getTime() - now;
  return msLeft > 0 ? { kind: 'open', shipBy, msLeft } : { kind: 'passed', shipBy };
}

export function shipmentBlocked(order: Pick<MarketplaceOrder, 'shipBy' | 'state' | 'shippedAt' | 'cancellationReason'>) {
  // A missed ship-by target alone never blocks shipment. Keep a block for orders
  // already flagged for cancellation/refund review until the owner verifies Stripe.
  return Boolean(order.cancellationReason);
}

export type CancellationStatus = 'none' | 'late' | 'cancellation_pending' | 'refund_pending' | 'refunded';
/** Honest cancellation status: never claims refunded until state is refunded. */
export function cancellationStatus(order: Pick<MarketplaceOrder, 'shipBy' | 'state' | 'shippedAt' | 'cancellationReason'>, now = Date.now()): CancellationStatus {
  if (order.state === 'refunded' && order.cancellationReason) return 'refunded';
  if (order.state === 'refund_pending' && order.cancellationReason) return 'refund_pending';
  if (order.cancellationReason) return 'cancellation_pending';
  if (order.state === 'paid' && deadlineInfo(order, now).kind === 'passed') return 'late';
  return 'none';
}

export const cancellationStatusCopy: Record<Exclude<CancellationStatus, 'none'>, string> = {
  late: 'The five-day ship-by target passed. The order remains active and can still be shipped; contact the owner if delayed.',
  cancellation_pending: 'This order was flagged under the former deadline rule. The owner must verify Stripe before restoring shipment.',
  refund_pending: 'A refund is pending with Stripe. It has not been confirmed yet.',
  refunded: 'The order was canceled and the full refund was confirmed.',
};

export function formatTimeLeft(ms: number) {
  const h = Math.floor(ms / 3_600_000);
  if (h >= 24) return `${Math.floor(h / 24)}d ${h % 24}h left`;
  return `${h}h ${Math.floor((ms % 3_600_000) / 60_000)}m left`;
}

/** Payout snapshots may be stale here (refunds can reverse transfers), so never show expected payout. */
export const NO_PAYOUT_STATES: string[] = ['refunded', 'canceled', 'refund_pending', 'disputed'];

export type SellerMoneyLine = { label: string; cents: number; strong?: boolean; testId: string };
/** Seller/admin only. Buyers must never receive these lines. */
export function sellerMoneyLines(order: MarketplaceOrder, canSeeMoney: boolean): SellerMoneyLine[] {
  if (!canSeeMoney) return [];
  const out: SellerMoneyLine[] = [];
  const fee = order.cancellationFeeCents ?? 0;
  if (fee > 0 && order.state === 'refunded') {
    out.push({ label: 'Cancellation fee assessed', cents: fee, testId: 'cancel-fee' });
    out.push({ label: 'Cancellation fee recovered so far', cents: order.cancellationFeeRecoveredCents ?? 0, testId: 'cancel-recovered' });
  }
  const bundleSaved = order.bundleDiscountCents ?? 0;
  if (bundleSaved > 0) out.push({ label: `Bundle platform-fee savings${order.bundleItemCount ? ` (${order.bundleItemCount} listings)` : ''}`, cents: bundleSaved, testId: 'bundle-savings' });
  const deduction = order.payoutDeductionCents ?? 0;
  if (order.actualPayoutCents != null && !NO_PAYOUT_STATES.includes(order.state)) {
    if (deduction > 0) out.push({ label: 'Cancellation arrears deducted', cents: -deduction, testId: 'payout-deduction' });
    out.push({ label: order.state === 'released' ? 'Payout released' : 'Expected payout (not yet released)', cents: order.actualPayoutCents, strong: true, testId: 'actual-payout' });
  }
  return out;
}

export function payoutNote(order: MarketplaceOrder): string | null {
  if (order.actualPayoutCents == null || NO_PAYOUT_STATES.includes(order.state)) return null;
  const done = order.state === 'released';
  if (order.actualPayoutCents === 0) {
    if ((order.payoutDeductionCents ?? 0) > 0) return done ? 'This payout was fully applied to cancellation fees owed; no transfer was sent.' : 'This payout will be fully applied to cancellation fees owed; no transfer will be sent.';
    return done ? 'No proceeds remained after fees and postage; no transfer was sent.' : 'No proceeds remain after fees and postage; no transfer will be sent.';
  }
  return order.state === 'released' ? null : 'Funds are not released until the transfer is completed.';
}

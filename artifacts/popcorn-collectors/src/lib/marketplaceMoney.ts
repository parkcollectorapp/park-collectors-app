import { sellerFees, type SaleItem } from '@workspace/api-zod/marketplace-policy';
export const MAX_TOTAL_CENTS = 99_999_999;
export const toCents = (dollars: number) => Math.round((Number.isFinite(dollars) ? dollars : 0) * 100);
export const centsLabel = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
export function quote(price: number, shipping = 0, item: SaleItem = {}) {
  const itemCents = toCents(price);
  const shippingCents = toCents(shipping);
  const grossCents = itemCents + shippingCents;
  return { itemCents, shippingCents, grossCents, ...sellerFees(grossCents, 1, item) };
}
export function validateListingMoney(type: string, price: number, shipping: number | undefined, item: SaleItem = {}): string {
  if (type === 'trade') return '';
  if (!Number.isFinite(price) || price < 0.5) return 'Enter an item price of at least $0.50.';
  if (shipping === undefined || !Number.isFinite(shipping) || shipping < 0) return 'Enter a shipping price of $0.00 or more.';
  if (Math.abs(price * 100 - toCents(price)) > 0.00001 || Math.abs(shipping * 100 - toCents(shipping)) > 0.00001) return 'Use no more than two decimal places for item and shipping prices.';
  if (quote(price, shipping).grossCents > MAX_TOTAL_CENTS) return 'Item plus shipping must be $999,999.99 or less.';
  try {
    if (quote(price, 0, item).netCents <= 0) return 'Item price must cover the item’s platform fee and 2.99% + $0.30 processing fee.';
  } catch (error) { return error instanceof Error ? error.message : 'Choose a valid item or set size.'; }
  return '';
}
export type OrderRole = { isBuyer: boolean; isSeller: boolean; isOwner: boolean };
export type OrderActionName = 'verify' | 'ship' | 'receive' | 'confirm_delivery' | 'release' | 'refund' | 'cancel' | 'report_issue' | 'resolve_issue' | 'restore_deadline' | 'archive_external' | 'restore_external_archive';
/** Buyer can accept delivery in any of these states; delivered allows a payout retry. */
export const BUYER_ACCEPT_STATES = ['paid', 'shipped', 'delivered'];
export const ISSUE_REPORT_STATES = ['paid', 'shipped', 'delivered', 'released'];
/** Actions that move money; these wait while a shipping label is being bought or reviewed. */
export const FINANCIAL_ACTIONS: OrderActionName[] = ['ship', 'receive', 'confirm_delivery', 'release', 'refund', 'cancel'];
export function availableActions(state: string, role: OrderRole, issueOpen = false): OrderActionName[] {
  const out: OrderActionName[] = [];
  const pending = state === 'listed' || state === 'reserved';
  if (pending && (role.isBuyer || role.isOwner)) out.push('verify');
  if (state === 'paid' && role.isSeller) out.push('ship');
  if (BUYER_ACCEPT_STATES.includes(state) && role.isBuyer && !issueOpen) out.push('receive');
  if (state === 'shipped' && role.isOwner) out.push('confirm_delivery');
  if (state === 'delivered' && role.isOwner && !issueOpen) out.push('release');
  if (['paid', 'shipped', 'delivered'].includes(state) && role.isOwner) out.push('refund');
  if (pending && (role.isBuyer || role.isSeller || role.isOwner)) out.push('cancel');
  if (ISSUE_REPORT_STATES.includes(state) && role.isBuyer && !issueOpen) out.push('report_issue');
  if (role.isOwner && issueOpen) out.push('resolve_issue');
  return out;
}
export const stateLabels: Record<string, string> = {
  listed: 'Unpaid checkout · inventory held', reserved: 'Checkout reserved', paid: 'Paid, awaiting shipment', shipped: 'Shipped',
  delivered: 'Delivered, awaiting release', released: 'Funds released to seller', canceled: 'Canceled',
  refund_pending: 'Refund pending', refunded: 'Refunded', disputed: 'Disputed',
  refund_failed: 'Refund failed — owner review needed', partial_refund_review: 'Partial refund — owner review needed',
};

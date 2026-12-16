import { sellerFees, type SaleItem } from "@workspace/api-zod/marketplace-policy";

export class MarketplaceError extends Error {
  constructor(message: string, public status = 409) { super(message); }
}

export function saleAmounts(item: number | string, shipping: number | string, saleItem: SaleItem = {}) {
  const itemNumber = Number(item), shippingNumber = Number(shipping);
  const itemCents = Math.round(itemNumber * 100), shippingCents = Math.round(shippingNumber * 100);
  if (!Number.isFinite(itemNumber) || !Number.isFinite(shippingNumber) ||
      Math.abs(itemNumber * 100 - itemCents) > 0.00001 ||
      Math.abs(shippingNumber * 100 - shippingCents) > 0.00001 ||
      itemCents < 50 || shippingCents < 0 || itemCents + shippingCents > 99_999_999) {
    throw new MarketplaceError("Sale price must be at least $0.50, with nonnegative shipping and at most two decimals. Total must not exceed $999,999.99.", 400);
  }
  const grossCents = itemCents + shippingCents;
  const fees = sellerFees(grossCents, 1, saleItem);
  if (fees.netCents <= 0) throw new MarketplaceError("The sale total must cover the item’s platform fee and 2.99% + $0.30 processing fee.", 400);
  return { itemCents, shippingCents, grossCents, ...fees };
}

export function mayAct(order: { buyer_id: string | null; seller_id: string; state: string }, actor: string, admin: boolean, action: string) {
  const buyer = order.buyer_id === actor, seller = order.seller_id === actor;
  if (!admin && !buyer && !seller) throw new MarketplaceError("Order not found.", 404);
  const allowed =
    action === "verify" && (admin || buyer || seller) ||
    action === "ship" && seller && order.state === "paid" ||
    action === "receive" && buyer && ["paid", "shipped", "delivered"].includes(order.state) ||
    action === "report_issue" && buyer && ["paid", "shipped", "delivered", "released"].includes(order.state) ||
    action === "resolve_issue" && admin ||
    action === "confirm_delivery" && admin && order.state === "shipped" ||
    action === "release" && admin && order.state === "delivered" ||
    action === "refund" && admin && ["paid", "shipped", "delivered", "refund_pending"].includes(order.state) ||
    action === "cancel" && (admin || buyer || seller) && order.state === "listed";
  if (!allowed) throw new MarketplaceError("This action is not allowed for your role or the order's current state.", 403);
}

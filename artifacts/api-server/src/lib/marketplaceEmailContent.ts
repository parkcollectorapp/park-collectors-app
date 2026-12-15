export type MarketplaceEmailEvent = "paid" | "shipped" | "delivered" | "canceled" | "delivery_review" | "issue_reported" | "issue_resolved" | "reassigned";
export type MarketplaceEmailRole = "buyer" | "seller";
export type MarketplaceEmailMessage = { subject: string; text: string; html: string };
export interface MarketplaceEmailOrder {
  id: string;
  bucket_name: string;
  item_cents: number;
  shipping_cents: number;
  gross_cents: number;
  net_cents: number;
  carrier: string | null;
  tracking_number: string | null;
  is_catalog_bucket: boolean;
  ship_by?: Date | string | null;
  cancellation_fee_cents?: number;
  guest_access_url?: string | null;
}

const money = (cents: number) => `$${(cents / 100).toFixed(2)}`;
const escapeHtml = (value: string) => value.replace(/[&<>"']/g,
  char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);

export function buildMarketplaceEmail(
  order: MarketplaceEmailOrder, event: MarketplaceEmailEvent, role: MarketplaceEmailRole, name: string,
): MarketplaceEmailMessage {
  const buyer = role === "buyer";
  const subject = event === "reassigned" ? `Order assignment updated: ${order.bucket_name}`
    : event === "delivery_review" ? `Delivery reported — please check your order: ${order.bucket_name}`
    : event === "issue_reported" ? `Delivery problem reported: ${order.bucket_name}`
    : event === "issue_resolved" ? `Delivery problem reviewed: ${order.bucket_name}`
    : event === "canceled" ? `Sale canceled and refunded: ${order.bucket_name}` : event === "paid"
    ? buyer ? `Purchase confirmed: ${order.bucket_name}` : `You made a sale! ${order.bucket_name}`
    : event === "shipped" ? `Shipping update: ${order.bucket_name}` : `Delivery confirmed: ${order.bucket_name}`;
  const intro = event === "reassigned"
    ? buyer
      ? "The owner changed the seller assigned to your order. Your payment remains recorded and the order is still active. Open My orders to review the updated seller and follow the order."
      : "The owner assigned this paid order to you. Please review the delivery address, ship-by target, item and seller proceeds in My orders before arranging shipment."
    : event === "delivery_review"
     ? "The carrier reports delivery. Have you received the item, and is everything satisfactory? Check the description, packaging, damages and any missing items. Open My orders to contact the seller, report a problem to an admin, or mark Delivered and accepted to release the seller funds sooner. If you do not accept or report a problem, funds automatically release 24 hours after delivery is recorded in the app. Carrier tracking alone does not start the timer. You can leave an optional seller review."
    : event === "issue_reported"
    ? "The buyer reported a problem and requested admin review. Open My orders to see the details and contact the other member. Unreleased seller funds are on hold until an admin records a resolution. A transfer already made cannot be automatically recalled."
    : event === "issue_resolved"
    ? "An admin recorded a resolution to the delivery problem. Open My orders to review it. Resolving a problem does not itself transfer funds or confirm the buyer accepted the item."
    : event === "canceled"
    ? buyer ? "This unshipped sale has been canceled. Stripe has confirmed your full refund. Your bank determines when it appears in your account."
      : "This unshipped sale has been canceled and the buyer fully refunded. Do not ship this order. Your cancellation fee is owed and will be deducted from future seller payouts; any unpaid remainder carries forward."
    : event === "paid"
    ? buyer ? "Your payment has been confirmed. Your seller can now prepare your order for shipment."
      : "You made a sale! The buyer's payment has been confirmed. The app will try to buy the cheapest available shipping label automatically. Open My orders to print it, then mark the order shipped after you hand the package to the carrier. If the label could not be created, the order will show why and you can arrange postage there."
    : event === "shipped"
      ? buyer ? "Your seller has marked your order as shipped. When it arrives, open My orders and tap Item received to confirm delivery."
        : "Your shipment details have been saved. The carrier and tracking number are shown below. Open My orders to check order status."
     : buyer ? `Delivery of your order has been recorded. Accept it in My orders to release seller funds sooner, or report a problem. If you do neither, funds automatically release 24 hours after delivery was recorded. A seller review is optional.${order.is_catalog_bucket ? " This bucket has been added to your collection; any existing purchase details and memories are preserved." : ""}`
         : "Delivery of your sale has been confirmed. Open My orders to check the seller payout status. If the buyer does not report a problem, funds automatically release 24 hours after the app records delivery; this email does not confirm that a payout has succeeded.";
  // The published origin was verified through deployment information. Never use
  // request Host headers or development domains in transactional member emails.
  const link = buyer && order.guest_access_url
    ? order.guest_access_url
    : `https://buckets.herewegovacations.com/orders?order=${encodeURIComponent(order.id)}`;
  const lines = [
    `Hi ${name.trim().split(/\s+/)[0] || "collector"},`,
    "", intro, "", `Item: ${order.bucket_name}`, `Order: ${order.id}`,
    `Item price: ${money(order.item_cents)}`, `Shipping: ${money(order.shipping_cents)}`,
    `Buyer total: ${money(order.gross_cents)}`,
    ...(event === "canceled" ? [`Buyer refund: ${money(order.gross_cents)}`,
      ...(!buyer ? [`Seller cancellation fee: ${money(order.cancellation_fee_cents ?? 0)} ($5 + 2.99% of the original buyer total + $0.30).`] : [])]
      : !buyer ? [`Expected seller payout after fees: ${money(order.net_cents)}`,
      ...(event === "paid" ? ["Any shipping label bought inside the app and outstanding cancellation fees are deducted from this payout separately."] : [])] : []),
    ...(event === "paid" && order.ship_by ? [`Ship-by target: ${new Date(order.ship_by).toISOString()}.`,
      "A missed ship-by target does not automatically cancel or refund this order. Contact the owner if shipment is delayed.",
      ...(!buyer ? ["If the owner manually cancels and fully refunds an unshipped order, seller cancellation fees may be deducted from future payouts. Creating a label alone is not shipment."] : [])] : []),
    ...(event !== "paid" && order.carrier ? [`Carrier: ${order.carrier}`] : []),
    ...(event !== "paid" && order.tracking_number ? [`Tracking number: ${order.tracking_number}`] : []),
     "", ...(event !== "canceled" ? ["Seller funds release when the buyer accepts delivery, or automatically 24 hours after delivery is recorded in the app if no delivery issue is reported, subject to payment and payout-account checks."] : []),
    "", `View your order: ${link}`, "", "The Park Collectors App",
  ];
  const text = lines.join("\n");
  return {
    subject, text,
    html: `<!doctype html><html><body style="margin:0;padding:24px;background:#111027;color:#f8f5ff;font-family:Arial,sans-serif"><main style="max-width:600px;margin:auto;padding:26px;border:1px solid #b99b50;border-radius:16px;background:#191832"><h1 style="font-family:Georgia,serif;color:#f2dfa3;font-size:26px">${escapeHtml(subject)}</h1><div style="white-space:pre-line;line-height:1.6">${escapeHtml(lines.slice(0, -3).join("\n"))}</div><p><a href="${escapeHtml(link)}" style="display:inline-block;padding:13px 20px;background:#d7b85f;color:#201b31;border-radius:24px;text-decoration:none">View My orders</a></p><p style="font-size:12px;color:#b8b2c5">Transactional update about your marketplace order. Never send payment outside the app.</p></main></body></html>`,
  };
}

export function buildOwnerMarketplacePurchaseEmail(order: {
  id: string;
  bucket_name: string;
  item_cents: number | string;
  shipping_cents: number | string;
  gross_cents: number | string;
  buyer_name: string;
  seller_name: string;
}): MarketplaceEmailMessage {
  const subject = `New Marketplace purchase: ${order.bucket_name}`;
  const link = `https://buckets.herewegovacations.com/admin`;
  const lines = [
    "A Marketplace payment has been verified.",
    "",
    `Order: ${order.id}`,
    `Item: ${order.bucket_name}`,
    `Buyer: ${order.buyer_name || "Guest buyer"}`,
    `Seller: ${order.seller_name || "Seller"}`,
    `Item price: ${money(Number(order.item_cents))}`,
    `Shipping: ${money(Number(order.shipping_cents))}`,
    `Buyer total: ${money(Number(order.gross_cents))}`,
    "",
    "Seller funds release when the buyer accepts delivery, or automatically 24 hours after delivery is recorded in the app if no delivery issue is reported.",
    "",
    `Review this order in the Owner Dashboard: ${link}`,
  ];
  return {
    subject,
    text: lines.join("\n"),
    html: `<!doctype html><html><body style="margin:0;padding:24px;background:#111027;color:#f8f5ff;font-family:Arial,sans-serif"><main style="max-width:600px;margin:auto;padding:26px;border:1px solid #b99b50;border-radius:16px;background:#191832"><h1 style="font-family:Georgia,serif;color:#f2dfa3;font-size:26px">${escapeHtml(subject)}</h1><div style="white-space:pre-line;line-height:1.6">${escapeHtml(lines.slice(0, -2).join("\n"))}</div><p><a href="${link}" style="display:inline-block;padding:13px 20px;background:#d7b85f;color:#201b31;border-radius:24px;text-decoration:none">Open Owner Dashboard</a></p><p style="font-size:12px;color:#b8b2c5">Marketplace purchase notification for app owners.</p></main></body></html>`,
  };
}

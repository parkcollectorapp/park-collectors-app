// Shared by the API and web app. Amounts are integer USD cents.
export const SHIPPING_DEADLINE_POLICY = {
  version: "ship-five-days-v1",
  hours: 120,
  cancellationFlatCents: 500,
  processingBasisPoints: 299,
  processingFixedCents: 30,
} as const;

export function cancellationFeeCents(grossCents: number) {
  if (!Number.isSafeInteger(grossCents) || grossCents < 0) throw new Error("Invalid cancellation amount.");
  return SHIPPING_DEADLINE_POLICY.cancellationFlatCents +
    Math.round(grossCents * SHIPPING_DEADLINE_POLICY.processingBasisPoints / 10000) +
    SHIPPING_DEADLINE_POLICY.processingFixedCents;
}

export const MARKETPLACE_FEES = {
  model: "category-item-v2",
  platformPerBucketCents: 500,
  processingBasisPoints: 299,
  processingFixedCents: 30,
} as const;

export const BUNDLE_SAVINGS = { minimumItems: 3, platformDiscountPercent: 20, maximumItems: 20 } as const;

// A listing/set is one purchase unit. A set of pins is not three purchases.
export function bundleSellerFees(grossCents: number, items: SaleItem[]) {
  if (!Number.isSafeInteger(grossCents) || grossCents < 0 || items.length < 2 || items.length > BUNDLE_SAVINGS.maximumItems)
    throw new Error("Invalid bundle.");
  const basePlatformFeeCents = items.reduce((sum,item)=>sum+platformFeePerSale(item),0);
  const bundleDiscountCents = items.length >= BUNDLE_SAVINGS.minimumItems
    ? Math.round(basePlatformFeeCents * BUNDLE_SAVINGS.platformDiscountPercent / 100) : 0;
  const platformFeeCents = basePlatformFeeCents-bundleDiscountCents;
  const processingFeeCents = Math.round(grossCents * MARKETPLACE_FEES.processingBasisPoints / 10000) + MARKETPLACE_FEES.processingFixedCents;
  const feeCents = platformFeeCents+processingFeeCents;
  return { platformFeeCents, processingFeeCents, feeCents, netCents:grossCents-feeCents, bundleDiscountCents };
}

export type SaleItem = { productCategory?: string; saleUnit?: string; itemCount?: number };

export function platformFeePerSale(item: SaleItem = {}) {
  const category = item.productCategory ?? "bucket";
  const unit = item.saleUnit ?? "single";
  const count = item.itemCount ?? 1;
  if (!["bucket", "sipper", "pin", "loungefly", "medallion", "ears"].includes(category) ||
      !["single", "set"].includes(unit) || !Number.isSafeInteger(count) || count < 1 || count > 1000) {
    throw new Error("Invalid item category or set size.");
  }
  if (unit === "set") {
    if (category === "pin" && count >= 2) return 500;
    if (category === "medallion" && count === 4) return 500;
    throw new Error("Pin sets need at least two pins. Medallion sets must contain exactly four. Other categories are sold individually.");
  }
  if (count !== 1) throw new Error("An individual listing must contain one item. Choose a set for multiple Pins or four Medallions.");
  return category === "pin" || category === "medallion" ? 100 : 500;
}

export function sellerFees(grossCents: number, quantity = 1, item: SaleItem = {}) {
  if (!Number.isSafeInteger(grossCents) || grossCents < 0 ||
      !Number.isSafeInteger(quantity) || quantity < 1) throw new Error("Invalid sale amount or bucket quantity.");
  const platformFeeCents = platformFeePerSale(item) * quantity;
  const processingFeeCents = Math.round(grossCents * MARKETPLACE_FEES.processingBasisPoints / 10_000) + MARKETPLACE_FEES.processingFixedCents;
  const feeCents = platformFeeCents + processingFeeCents;
  return { platformFeeCents, processingFeeCents, feeCents, netCents: grossCents - feeCents };
}

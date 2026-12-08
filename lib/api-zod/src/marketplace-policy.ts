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

// Owner-approved preorder; $65 is the selling price, not Disney's unannounced retail cost.
export const FIGMENT_HOLIDAY_PREORDER = {
  itemId: "369",
  offerId: "405d1f27-5d1d-4df4-8549-0a608a9d7369",
  version: "200cb9d8-66b9-4581-bf06-2a1576619e6f",
  title: "Figment Holiday Sweater",
  itemCents: 6500,
  releaseDate: "2026-11-27",
  shipFromPostalCode: "32830",
} as const;

export const CHRISTMAS_TRUCK_REQUEST = {
  itemId: "310",
  offerId: "267db160-15f7-46e7-92e4-654f9b270310",
  version: "20b8c36e-7853-49ef-9ee9-8e6260270310",
  title: "Holiday Christmas Tree Truck",
  itemCents: 5500,
  shipFromPostalCode: "32830",
} as const;

export const MICKEY_TRAIN_REQUEST = {
  itemId: "367",
  offerId: "8169985a-84ae-4c3d-88ab-30f153f00367",
  version: "6ceae93a-880a-4aec-9dd1-1d9d6c6c0367",
  title: "Mickey Train Light-Up",
  itemCents: 7500,
  shipFromPostalCode: "32830",
} as const;

export const SANTA_MICKEY_SIPPER_REQUEST = {
  itemId: "sipper-2026-santa-mickey",
  offerId: "82e0211a-7011-442c-b84f-066f04e11a3d",
  version: "72d18183-82ef-4d98-9915-8f1cda527237",
  title: "Santa Mickey Sipper",
  itemCents: 3999,
  shipFromPostalCode: "32830",
} as const;

export const TOY_STORY_GINGERBREAD_REQUEST = {
  itemId: "368",
  offerId: "3a30fb5e-ae61-41d8-bc8b-1cd160e0b368",
  version: "4a926ef7-9325-4685-9e5e-c04b45efb368",
  title: "Toy Story Gingerbread House",
  itemCents: 7000,
  shipFromPostalCode: "32830",
} as const;

export function isCalculatedRelease(category: string, itemId: string) {
  // Every release request uses a buyer-specific rate, never owner-set shipping.
  return !!itemId && ["bucket", "sippers", "pins", "loungefly", "medallions", "ears", "ice-cream-buckets"].includes(category);
}

// Shipping-rate calculation does not imply a future release date.
export function releaseShippingNotBefore(category: string, itemId: string): string | null {
  return category === "bucket" && itemId === FIGMENT_HOLIDAY_PREORDER.itemId ? FIGMENT_HOLIDAY_PREORDER.releaseDate : null;
}

export function isFutureReleaseDate(releaseDate: string | null | undefined, now = new Date()): boolean {
  if (!releaseDate) return false;
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return releaseDate > today;
}

export function isPreorderAvailable(category: string, itemId: string, now = new Date()): boolean {
  return isFutureReleaseDate(releaseShippingNotBefore(category, itemId), now);
}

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
  if (!["bucket", "sipper", "pin", "loungefly", "medallion", "ears", "ice-cream-bucket"].includes(category) ||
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

// Shared by the API and web app. Amounts are integer USD cents.
export const MARKETPLACE_FEES = {
  model: "flat-bucket-v1",
  platformPerBucketCents: 500,
  processingBasisPoints: 299,
  processingFixedCents: 30,
} as const;

export function sellerFees(grossCents: number, quantity = 1) {
  if (!Number.isSafeInteger(grossCents) || grossCents < 0 ||
      !Number.isSafeInteger(quantity) || quantity < 1) throw new Error("Invalid sale amount or bucket quantity.");
  const platformFeeCents = MARKETPLACE_FEES.platformPerBucketCents * quantity;
  const processingFeeCents = Math.round(grossCents * MARKETPLACE_FEES.processingBasisPoints / 10_000) + MARKETPLACE_FEES.processingFixedCents;
  const feeCents = platformFeeCents + processingFeeCents;
  return { platformFeeCents, processingFeeCents, feeCents, netCents: grossCents - feeCents };
}

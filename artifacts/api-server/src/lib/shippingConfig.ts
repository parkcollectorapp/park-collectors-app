// Owner-adjustable protective-box defaults, used for every catalog bucket.
// EasyPost expects ounces and inches. No catalog records need modification.
export const SHIPPING_CONFIG = {
  defaultParcel: { weightOz: 64, length: 14, width: 12, height: 12 },
  bucketParcels: {} as Record<string, { weightOz: number; length: number; width: number; height: number }>,
  quoteLifetimeMs: 15 * 60 * 1000,
  dimensionalDivisor: 166,
  // Rough first-digit ZIP region centroids; distance is an estimate, not a USPS zone.
  zipRegions: [[43,-71],[41,-76],[37,-78],[32,-84],[42,-84],[45,-96],[39,-94],[33,-99],[40,-110],[37,-120]],
  distanceBandsMiles: [300, 1000, 1800, Infinity],
  // Columns: near / regional / distant / cross-country; rows: billable pounds.
  estimates: [
    { maxLb: 5, cents: [995, 1295, 1595, 1895] },
    { maxLb: 10, cents: [1395, 1695, 2095, 2495] },
    { maxLb: 20, cents: [1895, 2295, 2795, 3295] },
    { maxLb: 40, cents: [2895, 3495, 4295, 4995] },
    { maxLb: 70, cents: [4295, 4995, 5995, 6995] },
  ],
};

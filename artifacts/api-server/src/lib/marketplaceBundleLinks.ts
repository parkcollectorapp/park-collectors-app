import { createHmac, timingSafeEqual } from "node:crypto";
import type { PoolClient } from "@workspace/db";
import { MarketplaceError } from "./marketplacePolicy";
import { SELLER_PHOTO_RULE_STARTED_AT } from "./listingPhotos";

type Sql = Pick<PoolClient, "query">;

export type MarketplaceBundleLinkItem = {
  listingId: number;
  priceCents: number;
};

type MarketplaceBundleSnapshotItem = MarketplaceBundleLinkItem & {
  listingPriceCents: number;
  reviewVersion: number;
  sellerZip: string;
};

export type MarketplaceBundlePayload = {
  version: 1;
  sellerId: string;
  items: MarketplaceBundleSnapshotItem[];
};

export type VerifiedMarketplaceBundleLink = {
  sellerId: string;
  sellerName: string;
  items: MarketplaceBundleLinkItem[];
  listingIds: number[];
  priceByListingId: Map<number, number>;
};

const MAX_ITEMS = 20;
const MAX_PRICE_CENTS = 99_999_999;

function signingSecret(secret = process.env.SESSION_SECRET) {
  if (!secret) throw new Error("Marketplace bundle-link signing is not configured.");
  return secret;
}

function signature(payload: string, secret?: string) {
  return createHmac("sha256", signingSecret(secret)).update(payload).digest("base64url");
}

function isValidPayload(value: unknown): value is MarketplaceBundlePayload {
  if (!value || typeof value !== "object") return false;
  const payload = value as Partial<MarketplaceBundlePayload>;
  if (payload.version !== 1 || typeof payload.sellerId !== "string" || payload.sellerId.length === 0 ||
      !Array.isArray(payload.items) || payload.items.length < 2 || payload.items.length > MAX_ITEMS) return false;
  const items = payload.items as MarketplaceBundleSnapshotItem[];
  return items.every(item => Number.isSafeInteger(item.listingId) && item.listingId > 0 &&
      Number.isSafeInteger(item.priceCents) && item.priceCents > 0 && item.priceCents <= MAX_PRICE_CENTS &&
      Number.isSafeInteger(item.listingPriceCents) && item.listingPriceCents > 0 &&
      Number.isSafeInteger(item.reviewVersion) && item.reviewVersion > 0 &&
      typeof item.sellerZip === "string" && /^[0-9]{5}(-[0-9]{4})?$/.test(item.sellerZip)) &&
    new Set(items.map(item => item.listingId)).size === items.length &&
    items.every((item, index) => index === 0 || items[index - 1].listingId < item.listingId) &&
    items.reduce((sum, item) => sum + item.priceCents, 0) <= MAX_PRICE_CENTS;
}

function signPayload(payload: MarketplaceBundlePayload, secret?: string) {
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  return `${encoded}.${signature(encoded, secret)}`;
}

export function verifyMarketplaceBundleToken(token: string, secret?: string): MarketplaceBundlePayload {
  if (typeof token !== "string" || token.length < 40 || token.length > 5000) {
    throw new MarketplaceError("This bundle link is invalid. Ask the seller to create a new one.", 400);
  }
  const [encoded, supplied, ...extra] = token.split(".");
  if (!encoded || !supplied || extra.length || !/^[A-Za-z0-9_-]+$/.test(encoded) ||
      !/^[A-Za-z0-9_-]{43}$/.test(supplied)) {
    throw new MarketplaceError("This bundle link is invalid. Ask the seller to create a new one.", 400);
  }
  const expected = Buffer.from(signature(encoded, secret));
  const received = Buffer.from(supplied);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    throw new MarketplaceError("This bundle link is invalid. Ask the seller to create a new one.", 400);
  }
  let payload: unknown;
  try {
    payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
  } catch {
    throw new MarketplaceError("This bundle link is invalid. Ask the seller to create a new one.", 400);
  }
  if (!isValidPayload(payload)) {
    throw new MarketplaceError("This bundle link is invalid. Ask the seller to create a new one.", 400);
  }
  return payload;
}

async function currentRows(sql: Sql, listingIds: number[]) {
  const { rows } = await sql.query(`SELECT l.*,coalesce(l.item_title,b.name) AS bucket_name,p.name AS seller_name
    FROM listings l LEFT JOIN buckets b ON b.id=l.bucket_id
    JOIN collector_profiles p ON p.id=l.member_id
    WHERE l.id=ANY($1::int[]) AND p.group_confirmed=true
      AND NOT EXISTS(SELECT 1 FROM member_account_controls c WHERE c.member_id=p.id AND c.suspended_at IS NOT NULL)
    ORDER BY l.id`, [listingIds]);
  return rows;
}

export function assertMarketplaceBundleRows(payload: MarketplaceBundlePayload, rows: any[]) {
  if (rows.length !== payload.items.length) {
    throw new MarketplaceError("This bundle is no longer available. Ask the seller to create a new link.", 409);
  }
  const seller = rows[0];
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index];
    const snapshot = payload.items[index];
    const rowPriceCents = Math.round(Number(row.price) * 100);
    const photoRequired = new Date(row.created_at) >= SELLER_PHOTO_RULE_STARTED_AT;
    const hasPhoto = row.photo_source === "upload" && Array.isArray(row.photo_ids) && row.photo_ids.length > 0;
    if (row.id !== snapshot.listingId || row.member_id !== payload.sellerId || row.member_id !== seller.member_id ||
        row.seller_zip !== snapshot.sellerZip || row.seller_zip !== seller.seller_zip ||
        rowPriceCents !== snapshot.listingPriceCents || row.review_version !== snapshot.reviewVersion ||
        row.review_status !== "approved" || row.status !== "listed" || row.quantity_available < 1 ||
        !["sale", "both"].includes(row.type) || row.bundle_eligible === false ||
        !row.seller_zip || photoRequired && !hasPhoto) {
      throw new MarketplaceError("This bundle is no longer available because an item changed or sold. Ask the seller for a new link.", 409);
    }
  }
  return seller;
}

export async function createMarketplaceBundleToken(
  sql: Sql,
  sellerId: string,
  requestedItems: MarketplaceBundleLinkItem[],
  secret?: string,
) {
  if (requestedItems.length < 2 || requestedItems.length > MAX_ITEMS ||
      new Set(requestedItems.map(item => item.listingId)).size !== requestedItems.length ||
      requestedItems.some(item => !Number.isSafeInteger(item.listingId) || item.listingId < 1 ||
        !Number.isSafeInteger(item.priceCents) || item.priceCents < 1 || item.priceCents > MAX_PRICE_CENTS) ||
      requestedItems.reduce((sum, item) => sum + item.priceCents, 0) > MAX_PRICE_CENTS) {
    throw new MarketplaceError("Choose 2–20 unique listings and valid bundle prices.", 400);
  }
  const items = [...requestedItems].sort((a, b) => a.listingId - b.listingId);
  const rows = await currentRows(sql, items.map(item => item.listingId));
  if (rows.length !== items.length) {
    throw new MarketplaceError("Every bundle item must be one of your currently available listings.", 409);
  }
  const snapshots: MarketplaceBundleSnapshotItem[] = items.map((item, index) => {
    const row = rows[index];
    const rowPriceCents = Math.round(Number(row.price) * 100);
    const photoRequired = new Date(row.created_at) >= SELLER_PHOTO_RULE_STARTED_AT;
    const hasPhoto = row.photo_source === "upload" && Array.isArray(row.photo_ids) && row.photo_ids.length > 0;
    if (row.member_id !== sellerId || row.review_status !== "approved" || row.status !== "listed" ||
        row.quantity_available < 1 || !["sale", "both"].includes(row.type) ||
        row.bundle_eligible === false || !row.seller_zip || photoRequired && !hasPhoto ||
        index > 0 && row.seller_zip !== rows[0].seller_zip) {
      throw new MarketplaceError("Bundle items must be your approved, available sale listings from one ship-from ZIP.", 409);
    }
    return {
      ...item,
      listingPriceCents: rowPriceCents,
      reviewVersion: row.review_version,
      sellerZip: row.seller_zip,
    };
  });
  return signPayload({ version: 1, sellerId, items: snapshots }, secret);
}

export async function verifyMarketplaceBundleLink(sql: Sql, token: string, secret?: string): Promise<VerifiedMarketplaceBundleLink> {
  const payload = verifyMarketplaceBundleToken(token, secret);
  const rows = await currentRows(sql, payload.items.map(item => item.listingId));
  const seller = assertMarketplaceBundleRows(payload, rows);
  return {
    sellerId: payload.sellerId,
    sellerName: seller.seller_name,
    items: payload.items.map(({ listingId, priceCents }) => ({ listingId, priceCents })),
    listingIds: payload.items.map(item => item.listingId),
    priceByListingId: new Map(payload.items.map(item => [item.listingId, item.priceCents])),
  };
}

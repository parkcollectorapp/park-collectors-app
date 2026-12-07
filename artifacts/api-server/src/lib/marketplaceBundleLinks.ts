import { createHmac, timingSafeEqual } from "node:crypto";
import type { PoolClient } from "@workspace/db";
import type { MarketplaceBundleLinkSnapshotItem } from "@workspace/db";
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
  payload: MarketplaceBundlePayload;
  status: "legacy" | "pending" | "approved" | "changes_requested";
  buyerNote: string;
  version: number;
  requestId?: number;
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

function requestTokenSignature(id: number, secret?: string) {
  return signature(`marketplace-bundle-request:${id}`, secret);
}

function signedRequestToken(id: number, secret?: string) {
  return `bundle-${id}.${requestTokenSignature(id, secret)}`;
}

function requestIdFromToken(token: string, secret?: string): number | null {
  const match = /^bundle-([1-9]\d*)\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!match) return null;
  const id = Number(match[1]);
  if (!Number.isSafeInteger(id)) throw new MarketplaceError("This bundle link is invalid. Ask the seller for a current link.", 400);
  const expected = Buffer.from(requestTokenSignature(id, secret));
  const received = Buffer.from(match[2]);
  if (expected.length !== received.length || !timingSafeEqual(expected, received)) {
    throw new MarketplaceError("This bundle link is invalid. Ask the seller for a current link.", 400);
  }
  return id;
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
  const snapshots = await createMarketplaceBundleSnapshot(sql, sellerId, requestedItems);
  return signPayload({ version: 1, sellerId, items: snapshots }, secret);
}

async function createMarketplaceBundleSnapshot(
  sql: Sql,
  sellerId: string,
  requestedItems: MarketplaceBundleLinkItem[],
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
  return snapshots;
}

export async function createMarketplaceBundleRequest(
  sql: Sql,
  sellerId: string,
  requestedItems: MarketplaceBundleLinkItem[],
  secret?: string,
) {
  const snapshots = await createMarketplaceBundleSnapshot(sql, sellerId, requestedItems);
  const { rows: [row] } = await sql.query(
    `INSERT INTO marketplace_bundle_links(seller_id,items)
     VALUES($1,$2::jsonb) RETURNING id,status,buyer_note,version,created_at,updated_at`,
    [sellerId, JSON.stringify(snapshots)],
  );
  if (!row) throw new MarketplaceError("The bundle could not be saved. Please try again.", 500);
  return {
    id: Number(row.id),
    token: signedRequestToken(Number(row.id), secret),
    status: row.status as "pending",
    buyerNote: row.buyer_note as string,
    version: Number(row.version),
    createdAt: row.created_at as Date,
    updatedAt: row.updated_at as Date,
    items: snapshots.map(({ listingId, priceCents }) => ({ listingId, priceCents })),
  };
}

export async function listMarketplaceBundleRequests(
  sql: Sql,
  sellerId: string,
  secret?: string,
) {
  const { rows } = await sql.query(
    `SELECT id,items,status,buyer_note,version,created_at,updated_at
       FROM marketplace_bundle_links
      WHERE seller_id=$1
      ORDER BY updated_at DESC,id DESC
      LIMIT 100`,
    [sellerId],
  );
  return rows.map(row => ({
    id: Number(row.id),
    token: signedRequestToken(Number(row.id), secret),
    status: row.status as "pending" | "approved" | "changes_requested",
    buyerNote: row.buyer_note as string,
    version: Number(row.version),
    createdAt: (row.created_at as Date).toISOString(),
    updatedAt: (row.updated_at as Date).toISOString(),
    items: (row.items as MarketplaceBundleLinkSnapshotItem[]).map(({ listingId, priceCents }) => ({ listingId, priceCents })),
  }));
}

export async function updateMarketplaceBundleRequest(
  sql: Sql,
  sellerId: string,
  id: number,
  version: number,
  requestedItems: MarketplaceBundleLinkItem[],
  secret?: string,
) {
  const { rows: [existing] } = await sql.query(
    `SELECT items,status,version FROM marketplace_bundle_links WHERE id=$1 AND seller_id=$2`,
    [id, sellerId],
  );
  if (!existing) throw new MarketplaceError("Saved bundle not found.", 404);
  if (Number(existing.version) !== version || existing.status !== "changes_requested") {
    throw new MarketplaceError("This bundle is no longer waiting for changes. Refresh and try again.", 409);
  }
  const previousItems = existing.items as MarketplaceBundleLinkSnapshotItem[];
  const previousIds = previousItems.map(item => item.listingId).sort((a, b) => a - b);
  const requestedIds = requestedItems.map(item => item.listingId).sort((a, b) => a - b);
  if (previousIds.length !== requestedIds.length || previousIds.some((item, index) => item !== requestedIds[index])) {
    throw new MarketplaceError("A revision must keep the same listings in this bundle.", 400);
  }
  const snapshots = await createMarketplaceBundleSnapshot(sql, sellerId, requestedItems);
  const { rows: [updated] } = await sql.query(
    `UPDATE marketplace_bundle_links
        SET items=$3::jsonb,status='pending',buyer_note='',buyer_responded_at=NULL,
            version=version+1,updated_at=now()
      WHERE id=$1 AND seller_id=$2 AND status='changes_requested' AND version=$4
      RETURNING id,status,buyer_note,version,created_at,updated_at`,
    [id, sellerId, JSON.stringify(snapshots), version],
  );
  if (!updated) throw new MarketplaceError("This bundle changed while you were editing it. Refresh and try again.", 409);
  return {
    id: Number(updated.id),
    token: signedRequestToken(Number(updated.id), secret),
    status: updated.status as "pending",
    buyerNote: updated.buyer_note as string,
    version: Number(updated.version),
    createdAt: (updated.created_at as Date).toISOString(),
    updatedAt: (updated.updated_at as Date).toISOString(),
    items: snapshots.map(({ listingId, priceCents }) => ({ listingId, priceCents })),
  };
}

export async function decideMarketplaceBundleRequest(
  sql: Sql,
  token: string,
  input: { version: number; action: "approve" | "request_changes"; note?: string },
  secret?: string,
) {
  const verified = await verifyMarketplaceBundleLink(sql, token, secret);
  if (!verified.requestId) throw new MarketplaceError("This older bundle link does not support buyer decisions.", 409);
  if (verified.version !== input.version || verified.status !== "pending") {
    throw new MarketplaceError("This bundle has already been updated. Reload the page and review it again.", 409);
  }
  if (input.action === "request_changes" && !input.note?.trim()) {
    throw new MarketplaceError("Add a short note describing the change you want.", 400);
  }
  const status = input.action === "approve" ? "approved" : "changes_requested";
  const buyerNote = input.action === "request_changes" ? input.note!.trim() : "";
  const { rows: [updated] } = await sql.query(
    `UPDATE marketplace_bundle_links
        SET status=$2,buyer_note=$3,buyer_responded_at=now(),version=version+1,updated_at=now()
      WHERE id=$1 AND status='pending' AND version=$4
      RETURNING id,status,buyer_note,version`,
    [verified.requestId, status, buyerNote, input.version],
  );
  if (!updated) throw new MarketplaceError("This bundle has already been updated. Reload the page and review it again.", 409);
  return { ...verified, status: updated.status as typeof status, buyerNote: updated.buyer_note as string, version: Number(updated.version) };
}

export async function verifyMarketplaceBundleLink(sql: Sql, token: string, secret?: string): Promise<VerifiedMarketplaceBundleLink> {
  const requestId = requestIdFromToken(token, secret);
  if (requestId !== null) {
    const { rows: [request] } = await sql.query(
      `SELECT r.id,r.seller_id,r.items,r.status,r.buyer_note,r.version,p.name AS seller_name
         FROM marketplace_bundle_links r
         JOIN collector_profiles p ON p.id=r.seller_id
        WHERE r.id=$1 AND p.group_confirmed=true`,
      [requestId],
    );
    if (!request) throw new MarketplaceError("This saved bundle link is no longer available.", 404);
    const items = request.items as MarketplaceBundleSnapshotItem[];
    const payload: MarketplaceBundlePayload = { version: 1, sellerId: request.seller_id as string, items };
    const rows = await currentRows(sql, items.map(item => item.listingId));
    assertMarketplaceBundleRows(payload, rows);
    return {
      sellerId: payload.sellerId,
      sellerName: request.seller_name as string,
      items: items.map(({ listingId, priceCents }) => ({ listingId, priceCents })),
      listingIds: items.map(item => item.listingId),
      priceByListingId: new Map(items.map(item => [item.listingId, item.priceCents])),
      payload,
      status: request.status as "pending" | "approved" | "changes_requested",
      buyerNote: request.buyer_note as string,
      version: Number(request.version),
      requestId: Number(request.id),
    };
  }
  const payload = verifyMarketplaceBundleToken(token, secret);
  const rows = await currentRows(sql, payload.items.map(item => item.listingId));
  const seller = assertMarketplaceBundleRows(payload, rows);
  return {
    sellerId: payload.sellerId,
    sellerName: seller.seller_name,
    items: payload.items.map(({ listingId, priceCents }) => ({ listingId, priceCents })),
    listingIds: payload.items.map(item => item.listingId),
    priceByListingId: new Map(payload.items.map(item => [item.listingId, item.priceCents])),
    payload,
    status: "legacy",
    buyerNote: "",
    version: 1,
  };
}

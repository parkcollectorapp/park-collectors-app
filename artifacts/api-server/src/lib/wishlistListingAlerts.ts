import type { NotificationSql } from "./memberNotificationTransport";
import { sql as sqlFragment, type SQL } from "drizzle-orm";

/** Bind this module's trusted PostgreSQL statements to the approval transaction. */
export function wishlistTransactionSql(execute: (statement: SQL) => Promise<unknown>): NotificationSql {
  return {query: (text: string, values: unknown[] = []) => execute(sqlFragment.join(
    text.split(/(\$\d+)/g).map(part => /^\$\d+$/.test(part)
      ? sqlFragment`${sqlFragment.param(values[Number(part.slice(1))-1])}` : sqlFragment.raw(part)),
    sqlFragment.empty(),
  ))} as unknown as NotificationSql;
}

/** Runs in the same transaction as approval; no historical-listing backfill. */
export async function enqueueWishlistListingAlerts(
  sql: NotificationSql, listingId: number, releaseIds: (id: string) => readonly string[],
) {
  const { rows: [listing] } = await sql.query(
    `SELECT * FROM listings WHERE id=$1 AND review_status='approved'
      AND status='listed' AND quantity_available>0 AND type IN('sale','both')`, [listingId]);
  if (!listing) return;
  const bucketIds = listing.bucket_id ? [...releaseIds(listing.bucket_id)] : [];
  await sql.query(`INSERT INTO member_notification_events(id,member_id,kind,source_id)
    SELECT 'wishlist:'||$1||':'||p.id,p.id,'wishlist',$1 FROM collector_profiles p
    WHERE p.group_confirmed=true AND p.id<>$2
      AND (EXISTS(SELECT 1 FROM bucket_states w WHERE w.member_id=p.id
        AND w.wishlisted=true AND w.bucket_id=ANY($3::text[]))
        OR EXISTS(SELECT 1 FROM reference_wishlists w WHERE w.member_id=p.id AND w.item_id=$4))
      AND NOT EXISTS(SELECT 1 FROM member_blocks b WHERE
        (b.blocker_id=p.id AND b.blocked_id=$2) OR (b.blocker_id=$2 AND b.blocked_id=p.id))
    ON CONFLICT(id) DO NOTHING`,
  [String(listingId), listing.member_id, bucketIds, listing.reference_item_id]);
}

/** Recheck live stock, matching wishlist and blocks before every delivery/retry. */
export async function wishlistListingStillRelevant(sql: NotificationSql, listingId: string, memberId: string) {
  const { rows: [match] } = await sql.query(`SELECT 1 FROM listings l
    JOIN collector_profiles p ON p.id=$2 AND p.group_confirmed=true
    WHERE l.id::text=$1 AND l.review_status='approved' AND l.status='listed'
      AND l.quantity_available>0 AND l.type IN('sale','both') AND l.member_id<>p.id
      AND NOT EXISTS(SELECT 1 FROM member_blocks b WHERE
        (b.blocker_id=p.id AND b.blocked_id=l.member_id) OR (b.blocker_id=l.member_id AND b.blocked_id=p.id))
      AND (EXISTS(SELECT 1 FROM reference_wishlists w WHERE w.member_id=p.id AND w.item_id=l.reference_item_id)
        OR EXISTS(SELECT 1 FROM bucket_states w WHERE w.member_id=p.id AND w.wishlisted=true
          AND COALESCE((SELECT canonical_id FROM catalog_design_members WHERE release_id=w.bucket_id),w.bucket_id)
            =COALESCE((SELECT canonical_id FROM catalog_design_members WHERE release_id=l.bucket_id),l.bucket_id)))`, [listingId, memberId]);
  return !!match;
}

import { randomUUID } from "node:crypto";
import type { pool } from "@workspace/db";
import type { SellerReview, SubmitSellerReviewInput } from "@workspace/api-zod";
import { MarketplaceError } from "./marketplacePolicy";

type Sql = Pick<typeof pool, "query">;
type ReviewRow = { id: string; rating: number; comment: string; reviewer_name: string | null; created_at: Date; is_automatic: boolean };
export const publicSellerReview = (row: ReviewRow): SellerReview => ({
  id: row.id, rating: row.rating, comment: row.comment,
  reviewerName: row.is_automatic ? "Automatic feedback" : row.reviewer_name ?? "Buyer",
  createdAt: row.created_at.toISOString(), isAutomatic: row.is_automatic,
});

/** A locked INSERT...SELECT derives both parties from the paid, delivered order.
 * The unique order key also protects against double clicks and concurrent requests.
 * A later refund does not erase legitimate feedback on a delivered purchase.
 */
export async function submitSellerReview(sql: Sql, orderId: string, buyerId: string, input: SubmitSellerReviewInput) {
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5 ||
      (input.comment !== undefined && (typeof input.comment !== "string" || input.comment.length > 2000)))
    throw new MarketplaceError("Choose 1–5 stars and keep the review within 2,000 characters.", 400);
  const { rows: [review] } = await sql.query<ReviewRow>(`
    WITH eligible AS (
      SELECT o.id,o.buyer_id,o.seller_id FROM marketplace_orders o
      WHERE o.id=$1 AND o.buyer_id=$2 AND o.buyer_id<>o.seller_id
        AND o.state IN ('delivered','released','refunding','refunded') AND o.paid_at IS NOT NULL AND o.delivered_at IS NOT NULL
      FOR UPDATE OF o
    ), inserted AS (
      INSERT INTO seller_reviews(id,order_id,buyer_id,seller_id,rating,comment)
      SELECT $3,e.id,e.buyer_id,e.seller_id,$4,$5 FROM eligible e
      ON CONFLICT (order_id) DO NOTHING RETURNING *
    )
    SELECT r.id,r.rating,r.comment,r.created_at,r.is_automatic,b.name AS reviewer_name
    FROM inserted r JOIN collector_profiles b ON b.id=r.buyer_id
  `, [orderId, buyerId, randomUUID(), input.rating, input.comment ?? ""]);
  if (review) return publicSellerReview(review);
  const { rows: [order] } = await sql.query("SELECT id FROM marketplace_orders WHERE id=$1 AND buyer_id=$2", [orderId, buyerId]);
  if (!order) throw new MarketplaceError("This purchase was not found.", 404);
  const { rows: [existing] } = await sql.query("SELECT id FROM seller_reviews WHERE order_id=$1", [orderId]);
  throw new MarketplaceError(existing ? "You have already reviewed this purchase." : "Feedback is available only after a paid purchase is confirmed delivered.", 409);
}

/** Add a transparent 5-star system review only after a completed, issue-free
 * order has reached the 24-hour no-response point. The order lock serializes
 * this with a buyer's manual review submission. */
export async function createAutomaticSellerReview(sql: Sql, orderId: string) {
  const { rows: [review] } = await sql.query<{ id: string }>(`
    WITH eligible AS (
      SELECT o.id,o.buyer_id,o.seller_id FROM marketplace_orders o
      WHERE o.id=$1 AND o.state='released' AND o.paid_at IS NOT NULL
        AND o.charge_id IS NOT NULL AND o.released_at IS NOT NULL
        AND o.delivered_at <= now() - interval '24 hours'
        AND o.refund_id IS NULL AND o.manual_archived_at IS NULL
        AND o.cancellation_reason IS NULL
        AND NOT EXISTS (SELECT 1 FROM order_delivery_issues i WHERE i.order_id=o.id)
      FOR UPDATE OF o
    ), inserted AS (
      INSERT INTO seller_reviews(id,order_id,buyer_id,seller_id,rating,comment,is_automatic)
      SELECT $2,e.id,e.buyer_id,e.seller_id,5,'',true FROM eligible e
      ON CONFLICT (order_id) DO NOTHING RETURNING id
    )
    SELECT id FROM inserted
  `, [orderId, randomUUID()]);
  return Boolean(review);
}

export async function sellerReviews(sql: Sql, sellerId: string, page = 1) {
  if (!Number.isInteger(page) || page < 1 || page > 100000)
    throw new MarketplaceError("Invalid review page.", 400);
  const { rows: [result] } = await sql.query<{ total: string; average: string | null; reviews: Array<{
    id: string; rating: number; comment: string; reviewerName: string; createdAt: string; isAutomatic: boolean;
  }> }>(`
    WITH visible AS (
      SELECT r.id,r.rating,r.comment,r.created_at,r.is_automatic,
        CASE WHEN r.is_automatic THEN 'Automatic feedback' ELSE b.name END AS reviewer_name
      FROM seller_reviews r JOIN marketplace_orders o ON o.id=r.order_id
      LEFT JOIN collector_profiles b ON b.id=r.buyer_id
      WHERE r.seller_id=$1 AND (r.is_automatic OR r.buyer_id=o.buyer_id) AND r.seller_id=o.seller_id
        AND o.state IN ('delivered','released','refunding','refunded')
        AND o.paid_at IS NOT NULL AND o.delivered_at IS NOT NULL
    ), paged AS (
      SELECT * FROM visible ORDER BY created_at DESC,id DESC LIMIT 20 OFFSET $2
    )
    SELECT (SELECT count(*)::text FROM visible) AS total,
      (SELECT round(avg(rating),1)::text FROM visible) AS average,
      coalesce((SELECT json_agg(json_build_object('id',id,'rating',rating,'comment',comment,
        'reviewerName',reviewer_name,'createdAt',created_at,'isAutomatic',is_automatic) ORDER BY created_at DESC,id DESC) FROM paged),'[]'::json) AS reviews
  `, [sellerId, (page - 1) * 20]);
  const reviewCount = Number(result.total);
  return { averageRating: result.average === null ? null : Number(result.average),
    reviewCount, reviews: result.reviews, page, hasMore: page * 20 < reviewCount };
}

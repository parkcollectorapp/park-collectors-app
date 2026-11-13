import type { pool } from "@workspace/db";
import type { ResellerRank } from "@workspace/api-zod";

/** Public reseller sales totals only; never select contacts, prices or collections. */
export async function resellerRankings(sql: Pick<typeof pool, "query">, viewerId: string) {
  const { rows } = await sql.query<{
    member_id: string; name: string; items_sold: string; completed_sales: string;
  }>(`
    SELECT p.id AS member_id, p.name,
      coalesce(sum(CASE WHEN o.id IS NOT NULL THEN
        CASE WHEN o.quantity > 1 THEN o.quantity ELSE coalesce(l.item_count, o.quantity, 1) END
        ELSE 0 END), 0)::text AS items_sold,
      count(o.id)::text AS completed_sales
    FROM collector_profiles p
    LEFT JOIN marketplace_orders o ON o.seller_id=p.id
      AND o.state='released' AND o.paid_at IS NOT NULL AND o.delivered_at IS NOT NULL
      AND o.released_at IS NOT NULL AND o.refund_id IS NULL AND o.refunded_at IS NULL
      AND o.buyer_id IS DISTINCT FROM o.seller_id
    LEFT JOIN listings l ON l.id=o.listing_id
    WHERE p.member_type='reseller' AND p.group_confirmed=true
    GROUP BY p.id,p.name
  `);
  const sellers: ResellerRank[] = rows.map(row => {
    const itemsSold = Number(row.items_sold), completedSales = Number(row.completed_sales);
    if (!Number.isSafeInteger(itemsSold) || !Number.isSafeInteger(completedSales) || itemsSold < 0 || completedSales < 0)
      throw new Error("Invalid reseller sales totals.");
    return { memberId: row.member_id, name: row.name, itemsSold, completedSales, rank: null };
  });
  const ranked = sellers.filter(seller => seller.itemsSold > 0)
    .sort((a, b) => b.itemsSold - a.itemsSold || a.name.localeCompare(b.name) || a.memberId.localeCompare(b.memberId));
  ranked.forEach((seller, index) => {
    seller.rank = index > 0 && seller.itemsSold === ranked[index - 1].itemsSold ? ranked[index - 1].rank : index + 1;
  });
  return { rankings: ranked.slice(0, 50), yourRank: sellers.find(seller => seller.memberId === viewerId) ?? null };
}

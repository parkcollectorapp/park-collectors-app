import type { PoolClient } from "@workspace/db";
import { isAdminEmail } from "./collectorAccess";
import { MarketplaceError } from "./marketplacePolicy";
import { enqueueMarketplaceEmails } from "./marketplaceEmails";

type Sql = Pick<PoolClient, "query">;
export async function assertNoDeliveryIssue(sql: Sql, id: string) {
  const { rows } = await sql.query("SELECT 1 FROM order_delivery_issues WHERE order_id=$1 AND resolved_at IS NULL", [id]);
  if (rows.length) throw new MarketplaceError("Seller funds are on hold while the delivery issue is reviewed. Contact the seller or ask an admin to resolve it.", 409);
}

/** Caller must hold the same order advisory lock used for receive and release. */
export async function recordDeliveryIssue(sql: Sql, id: string, actor: string | null, action: string,
  input?: { issueCategory?: string; issueDetails?: string }) {
  const details = input?.issueDetails?.trim();
  if (!details || details.length > 2000) throw new MarketplaceError("Describe the problem or resolution in 1–2,000 characters.", 400);
  await sql.query("BEGIN");
  try {
    const revision=new Date().toISOString();
    if (action === "report_issue") {
      if (!["description", "packaging", "damage", "missing", "other"].includes(input?.issueCategory ?? ""))
        throw new MarketplaceError("Choose the type of delivery problem.", 400);
      const {rows:[current]}=await sql.query("SELECT category,details,resolved_at FROM order_delivery_issues WHERE order_id=$1",[id]);
      if(current && !current.resolved_at && current.category===input!.issueCategory && current.details===details) {
        await sql.query("COMMIT"); return;
      }
      await sql.query(`INSERT INTO order_delivery_issues(order_id,category,details,reported_at,reported_by)
        VALUES($1,$2,$3,$4,$5) ON CONFLICT(order_id) DO UPDATE SET
          history=order_delivery_issues.history || jsonb_build_array(jsonb_build_object(
            'category',order_delivery_issues.category,'details',order_delivery_issues.details,
            'reportedAt',order_delivery_issues.reported_at,'reportedBy',order_delivery_issues.reported_by,
            'resolvedAt',order_delivery_issues.resolved_at,
            'resolution',order_delivery_issues.resolution,'resolvedBy',order_delivery_issues.resolved_by)),
          category=excluded.category,details=excluded.details,reported_at=excluded.reported_at,reported_by=excluded.reported_by,
          resolved_at=NULL,resolution=NULL,resolved_by=NULL`,
      [id,input!.issueCategory,details,revision,actor]);
      const { rows: members } = await sql.query("SELECT id,email FROM collector_profiles WHERE group_confirmed=true");
      // Use the existing exact owner allowlist, never membership type/lifetime flags.
      const { rows: [order] } = await sql.query("SELECT buyer_id,seller_id FROM marketplace_orders WHERE id=$1",[id]);
      for (const member of members) {
        if (member.id === actor || !(member.id === order.seller_id || isAdminEmail(member.email))) continue;
        await sql.query(`INSERT INTO member_notification_events(id,member_id,kind,source_id,email_status)
          VALUES($1,$2,'order_issue',$3,'skipped') ON CONFLICT(id) DO UPDATE SET read_at=NULL`,
        [`order-issue:${id}:${member.id}:${revision}`,member.id,id]);
      }
      await enqueueMarketplaceEmails(sql,id,"issue_reported",revision);
    } else {
      const { rowCount } = await sql.query(`UPDATE order_delivery_issues SET resolved_at=$2,resolved_by=$3,resolution=$4
        WHERE order_id=$1 AND resolved_at IS NULL`,[id,revision,actor,details]);
      if (!rowCount) throw new MarketplaceError("There is no open delivery issue to resolve.",409);
      await enqueueMarketplaceEmails(sql,id,"issue_resolved",revision);
    }
    await sql.query("COMMIT");
  } catch (error) { await sql.query("ROLLBACK"); throw error; }
}

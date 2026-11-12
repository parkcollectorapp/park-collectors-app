import { createHash } from "node:crypto";
import type { OwnerMember } from "@workspace/api-zod";
import { isAdminEmail } from "./collectorAccess";

export type MemberAccountRow = {
  id: string; name: string; email: string; phone: string;
  member_type: OwnerMember["memberType"]; joined_at: Date;
  suspended_at: Date | null; suspension_reason: string | null;
};

export const memberAccountSelect = `SELECT p.id,p.name,p.email,p.phone,p.member_type,p.joined_at,
  c.suspended_at,c.suspension_reason FROM collector_profiles p
  LEFT JOIN member_account_controls c ON c.member_id=p.id`;

export function ownerMember(row: MemberAccountRow): OwnerMember {
  return {
    id: row.id, name: row.name, email: row.email, phone: row.phone,
    memberType: row.member_type, joinedAt: new Date(row.joined_at).toISOString(),
    isAdmin: isAdminEmail(row.email), suspended: !!row.suspended_at,
    suspensionReason: row.suspension_reason ?? "",
    // Includes member self-edits too, not just edits from this dashboard.
    version: createHash("sha256").update(JSON.stringify([
      row.name, row.email, row.phone, row.member_type,
      row.suspended_at, row.suspension_reason,
    ])).digest("hex"),
  };
}

import { pgTable, text, timestamp, serial, jsonb } from "drizzle-orm/pg-core";
import { collectorProfilesTable } from "./index";

// Suspension is application access control, not deletion or a payment action.
export const memberAccountControlsTable = pgTable("member_account_controls", {
  memberId: text("member_id").primaryKey().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  suspendedAt: timestamp("suspended_at", { withTimezone: true }),
  suspensionReason: text("suspension_reason").notNull().default(""),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  updatedBy: text("updated_by").notNull(),
});

export const memberAccountAuditTable = pgTable("member_account_audit", {
  id: serial("id").primaryKey(),
  memberId: text("member_id").notNull(),
  actorId: text("actor_id").notNull(),
  changedAt: timestamp("changed_at", { withTimezone: true }).notNull().defaultNow(),
  changes: jsonb("changes").notNull(),
});

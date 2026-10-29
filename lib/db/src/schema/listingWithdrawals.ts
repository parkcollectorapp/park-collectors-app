import { index, integer, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";

// Deliberately independent of the deleted listing and catalog/profile cascades:
// the owner needs a durable snapshot, not a reference to a vanished record.
export const listingWithdrawalsTable = pgTable("listing_withdrawals", {
  id: serial("id").primaryKey(),
  listingId: integer("listing_id").notNull().unique(),
  memberId: text("member_id").notNull(),
  memberName: text("member_name").notNull(),
  itemName: text("item_name").notNull(),
  action: text("action").notNull(),
  reason: text("reason").notNull(),
  note: text("note").notNull().default(""),
  removedAt: timestamp("removed_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  index("listing_withdrawals_period_member_idx").on(table.removedAt, table.memberId),
]);

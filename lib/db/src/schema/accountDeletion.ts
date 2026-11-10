import { boolean, index, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// No cascading profile FK: a minimal request/audit receipt can survive fulfillment.
// It is not a command to delete a profile, order, or authentication identity.
export const accountDeletionRequestsTable = pgTable("account_deletion_requests", {
  id: text("id").primaryKey(),
  memberId: text("member_id"),
  email: text("email").notNull(),
  note: text("note").notNull().default(""),
  source: text("source").notNull(),
  status: text("status").notNull().default("received"),
  identityVerified: boolean("identity_verified").notNull().default(false),
  reviewNote: text("review_note").notNull().default(""),
  reviewedBy: text("reviewed_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true, precision: 3 }).notNull().defaultNow(),
}, t => [
  index("account_deletion_member_idx").on(t.memberId),
  index("account_deletion_status_idx").on(t.status, t.createdAt),
  index("account_deletion_email_idx").on(t.email),
]);

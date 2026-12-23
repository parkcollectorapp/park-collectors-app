import { index, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { collectorProfilesTable } from "./index";

export const supportMessagesTable = pgTable("support_messages", {
  id: text("id").primaryKey(),
  senderProfileId: text("sender_profile_id")
    .notNull()
    .references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  senderName: text("sender_name").notNull(),
  senderEmail: text("sender_email").notNull(),
  subject: text("subject"),
  message: text("message").notNull(),
  readAt: timestamp("read_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  index("support_messages_created_idx").on(table.createdAt),
  index("support_messages_read_idx").on(table.readAt, table.createdAt),
]);

export type SupportMessage = typeof supportMessagesTable.$inferSelect;

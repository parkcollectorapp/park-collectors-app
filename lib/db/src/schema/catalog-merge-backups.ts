import { jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Preserve the original member-entered values when duplicate release rows collapse.
// This is private audit data, never exposed through the collector API.
export const catalogMergeBackupsTable = pgTable("catalog_merge_backups", {
  key: text("key").primaryKey(),
  merge: text("merge").notNull(),
  tableName: text("table_name").notNull(),
  originalRow: jsonb("original_row").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

import { date, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

export const ownerDailyReportDeliveriesTable = pgTable("owner_daily_report_deliveries", {
  reportDay: date("report_day", { mode: "string" }).notNull(),
  reportType: text("report_type").notNull(),
  status: text("status").notNull().default("pending"),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
}, table => [primaryKey({ columns: [table.reportDay, table.reportType] })]);

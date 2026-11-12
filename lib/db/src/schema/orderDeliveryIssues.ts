import { pgTable, text, jsonb, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

// Separate from the payment state: a problem must block payout without erasing
// verified payment, shipment, delivery, or existing review history.
export const orderDeliveryIssuesTable = pgTable("order_delivery_issues", {
  orderId: text("order_id").primaryKey(),
  category: text("category").notNull(),
  details: text("details").notNull(),
  reportedAt: timestamp("reported_at", { withTimezone: true }).notNull(),
  reportedBy: text("reported_by").notNull(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolution: text("resolution"),
  resolvedBy: text("resolved_by"),
  history: jsonb("history").notNull().default([]),
});
export const insertOrderDeliveryIssueSchema = createInsertSchema(orderDeliveryIssuesTable);
export type InsertOrderDeliveryIssue = z.infer<typeof insertOrderDeliveryIssueSchema>;
export type OrderDeliveryIssue = typeof orderDeliveryIssuesTable.$inferSelect;

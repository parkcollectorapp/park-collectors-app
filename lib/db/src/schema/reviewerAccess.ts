import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";

// Fixed-window limits survive process restarts and work across app instances.
// No passwords, emails, raw IPs, tickets, or Clerk identities are stored here.
export const reviewerLoginLimitsTable = pgTable("reviewer_login_limits", {
  key: text("key").primaryKey(),
  attempts: integer("attempts").notNull().default(1),
  windowStartedAt: timestamp("window_started_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("reviewer_login_limits_updated_idx").on(t.updatedAt)]);

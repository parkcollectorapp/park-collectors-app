import { boolean, date, index, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

export const memberActivitySessionsTable = pgTable("member_activity_sessions", {
  sessionHash: text("session_hash").primaryKey(),
  memberId: text("member_id").notNull(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  lastHeartbeat: timestamp("last_heartbeat", { withTimezone: true }).notNull().defaultNow(),
  isActive: boolean("is_active").notNull().default(true),
}, table => [index("member_activity_sessions_member_idx").on(table.memberId)]);

export const memberActivityWeeksTable = pgTable("member_activity_weeks", {
  memberId: text("member_id").notNull(),
  weekStart: date("week_start", { mode: "string" }).notNull(),
  signIns: integer("sign_ins").notNull().default(0),
  activeSeconds: integer("active_seconds").notNull().default(0),
}, table => [
  primaryKey({ columns: [table.memberId, table.weekStart] }),
  index("member_activity_weeks_week_idx").on(table.weekStart),
]);

export const memberFeatureVisitsTable = pgTable("member_feature_visits", {
  eventId: text("event_id").primaryKey(),
  memberId: text("member_id").notNull(),
  weekStart: date("week_start", { mode: "string" }).notNull(),
  feature: text("feature").notNull(),
  visitedAt: timestamp("visited_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  index("member_feature_visits_member_week_idx").on(table.memberId, table.weekStart),
  index("member_feature_visits_week_feature_idx").on(table.weekStart, table.feature),
]);

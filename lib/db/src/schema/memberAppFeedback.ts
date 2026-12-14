import { check, index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

export const memberAppFeedbackTable = pgTable("member_app_feedback", {
  memberId: text("member_id").primaryKey(),
  rating: integer("rating"),
  likes: text("likes"),
  dislikes: text("dislikes"),
  improvements: text("improvements"),
  dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
  submittedAt: timestamp("submitted_at", { withTimezone: true }),
  emailStatus: text("email_status").notNull().default("pending"),
  emailAttempts: integer("email_attempts").notNull().default(0),
  emailFirstAttemptAt: timestamp("email_first_attempt_at", { withTimezone: true }),
  emailNextAttemptAt: timestamp("email_next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
  emailLockedAt: timestamp("email_locked_at", { withTimezone: true }),
  emailSentAt: timestamp("email_sent_at", { withTimezone: true }),
  emailProviderId: text("email_provider_id"),
  emailError: text("email_error"),
}, table => [
  check("member_app_feedback_rating_range", sql`${table.rating} IS NULL OR ${table.rating} BETWEEN 1 AND 5`),
  index("member_app_feedback_submitted_idx").on(table.submittedAt),
  check("member_app_feedback_email_status", sql`${table.emailStatus} IN ('pending','sending','retry','sent','failed')`),
  index("member_app_feedback_email_queue_idx")
    .on(table.emailStatus, table.emailNextAttemptAt)
    .where(sql`${table.submittedAt} IS NOT NULL`),
]);

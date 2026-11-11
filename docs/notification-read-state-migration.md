# Notification read-state migration

The Drizzle schema adds a nullable `read_at` timestamp and a recipient/read-state
index to `member_notification_events`. No table, existing column, or history is
removed or renamed. Existing alerts remain unread (`NULL`); delivery and email
status are independent of the member's read status.

Apply the development schema with `pnpm --filter @workspace/db run push`.
The existing post-merge script applies it to development after task merges.
Publish applies the additive schema difference to the managed production database
before the new app starts. Keep production data; do not select a data overwrite.
There is no application startup DDL or custom production migration script.

Read actions only update `read_at` for the authenticated recipient. Mark-all uses
one statement snapshot; alerts committed after that statement remain unread.
Opening the list does not mark anything read. Opening an alert or pressing its
Mark read button persists its read timestamp. A repeated mark preserves that
timestamp and never deletes the alert.

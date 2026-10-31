import { pgTable, text, timestamp, primaryKey } from 'drizzle-orm/pg-core';
import { createInsertSchema } from 'drizzle-zod';
import { z } from 'zod/v4';
import { collectorProfilesTable } from './index';

// Only owned non-bucket catalog items are stored. Uncollect removes this row.
export const referenceCollectionsTable = pgTable('reference_collections', {
  memberId: text('member_id').notNull().references(() => collectorProfilesTable.id, { onDelete: 'cascade' }),
  itemId: text('item_id').notNull(),
  category: text('category').notNull(),
  addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [primaryKey({ columns: [table.memberId, table.itemId] })]);
export const insertReferenceCollectionSchema = createInsertSchema(referenceCollectionsTable);
export type InsertReferenceCollection = z.infer<typeof insertReferenceCollectionSchema>;
export type ReferenceCollection = typeof referenceCollectionsTable.$inferSelect;

// Wishlist membership is independent of owned collection membership.
export const referenceWishlistsTable = pgTable('reference_wishlists', {
  memberId: text('member_id').notNull().references(() => collectorProfilesTable.id, { onDelete: 'cascade' }),
  itemId: text('item_id').notNull(),
  category: text('category').notNull(),
  addedAt: timestamp('added_at', { withTimezone: true }).notNull().defaultNow(),
}, table => [primaryKey({ columns: [table.memberId, table.itemId] })]);
export const insertReferenceWishlistSchema = createInsertSchema(referenceWishlistsTable);
export type InsertReferenceWishlist = z.infer<typeof insertReferenceWishlistSchema>;
export type ReferenceWishlist = typeof referenceWishlistsTable.$inferSelect;

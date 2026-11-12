import { pgTable, text, integer, boolean, timestamp, jsonb, index, uniqueIndex } from 'drizzle-orm/pg-core';
import { createInsertSchema } from 'drizzle-zod';
import { sql } from 'drizzle-orm';
import { collectorProfilesTable } from './index';

// Application procurement quotes and order snapshots, not a duplicate Stripe catalog.
export const releaseRequestOffersTable = pgTable('release_request_offers', {
  id: text('id').primaryKey(),
  category: text('category').notNull(),
  itemId: text('item_id').notNull(),
  title: text('title').notNull(),
  itemCents: integer('item_cents').notNull(),
  shippingCents: integer('shipping_cents').notNull(),
  active: boolean('active').notNull().default(false),
  version: text('version').notNull(),
  stripePriceId: text('stripe_price_id'),
  updatedAt: timestamp('updated_at', {withTimezone:true}).notNull().defaultNow(),
}, table => [uniqueIndex('release_request_offer_item_idx').on(table.category, table.itemId)]);

export const releaseRequestsTable = pgTable('release_requests', {
  id: text('id').primaryKey(),
  offerId: text('offer_id').notNull().references(()=>releaseRequestOffersTable.id),
  offerVersion: text('offer_version').notNull(),
  buyerId: text('buyer_id').notNull().references(()=>collectorProfilesTable.id),
  category: text('category').notNull(),
  itemId: text('item_id').notNull(),
  title: text('title').notNull(),
  itemCents: integer('item_cents').notNull(),
  shippingCents: integer('shipping_cents').notNull(),
  grossCents: integer('gross_cents').notNull(),
  feeCents: integer('fee_cents').notNull(),
  platformFeeCents: integer('platform_fee_cents').notNull(),
  processingFeeCents: integer('processing_fee_cents').notNull(),
  feeModel: text('fee_model').notNull(),
  netCents: integer('net_cents').notNull(),
  shippingDetails: jsonb('shipping_details').notNull(),
  shippingQuote: jsonb('shipping_quote'),
  state: text('state').notNull().default('checkout'),
  declinedBy: text('declined_by').array().notNull().default(sql`'{}'::text[]`),
  checkoutSessionId: text('checkout_session_id').unique(),
  paymentIntentId: text('payment_intent_id').unique(),
  chargeId: text('charge_id').unique(),
  sellerId: text('seller_id').references(()=>collectorProfilesTable.id),
  orderId: text('order_id').unique(),
  refundId: text('refund_id').unique(),
  refundError: text('refund_error'),
  retryAt: timestamp('retry_at',{withTimezone:true}),
  createdAt: timestamp('created_at',{withTimezone:true}).notNull().defaultNow(),
  paidAt: timestamp('paid_at',{withTimezone:true}),
  expiresAt: timestamp('expires_at',{withTimezone:true}),
}, table => [
  index('release_requests_state_expiry_idx').on(table.state,table.expiresAt),
  index('release_requests_buyer_idx').on(table.buyerId),
]);
export const insertReleaseRequestOfferSchema=createInsertSchema(releaseRequestOffersTable);
export const insertReleaseRequestSchema=createInsertSchema(releaseRequestsTable);
export type ReleaseRequestOfferRow=typeof releaseRequestOffersTable.$inferSelect;
export type ReleaseRequestRow=typeof releaseRequestsTable.$inferSelect;

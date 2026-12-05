import { sql } from "drizzle-orm";
import { pgTable, serial, integer, text, timestamp, uniqueIndex, jsonb } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";
import { collectorProfilesTable, listingsTable } from "./index";

export const marketplaceOffersTable = pgTable("marketplace_offers", {
  id: serial("id").primaryKey(),
  listingId: integer("listing_id").notNull().references(() => listingsTable.id, { onDelete: "cascade" }),
  bundleListingIds: integer("bundle_listing_ids").array().notNull().default(sql`'{}'::integer[]`),
  bundleListingSnapshots: jsonb("bundle_listing_snapshots").$type<Record<string, { priceCents: number; reviewVersion: number; counterCents?: number }>>().notNull().default(sql`'{}'::jsonb`),
  buyerId: text("buyer_id").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  sellerId: text("seller_id").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  amountCents: integer("amount_cents").notNull(),
  listingPrice: text("listing_price").notNull(),
  listingVersion: integer("listing_version").notNull().default(1),
  status: text("status").notNull().default("pending"),
  proposerId: text("proposer_id").notNull(),
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [uniqueIndex("marketplace_offer_buyer_listing_idx").on(t.listingId, t.buyerId)]);
export const insertMarketplaceOfferSchema = createInsertSchema(marketplaceOffersTable).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertMarketplaceOffer = z.infer<typeof insertMarketplaceOfferSchema>;

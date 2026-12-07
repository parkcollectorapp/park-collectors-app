import { index, integer, jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { collectorProfilesTable } from "./index";

export type MarketplaceBundleLinkSnapshotItem = {
  listingId: number;
  priceCents: number;
  listingPriceCents: number;
  reviewVersion: number;
  sellerZip: string;
};

export const marketplaceBundleLinksTable = pgTable("marketplace_bundle_links", {
  id: serial("id").primaryKey(),
  sellerId: text("seller_id").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  items: jsonb("items").$type<MarketplaceBundleLinkSnapshotItem[]>().notNull(),
  status: text("status").notNull().default("pending"),
  buyerNote: text("buyer_note").notNull().default(""),
  version: integer("version").notNull().default(1),
  buyerRespondedAt: timestamp("buyer_responded_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  index("marketplace_bundle_links_seller_updated_idx").on(table.sellerId, table.updatedAt),
]);

export type MarketplaceBundleLinkRow = typeof marketplaceBundleLinksTable.$inferSelect;

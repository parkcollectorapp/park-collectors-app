import { integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { collectorProfilesTable, listingsTable } from "./index";

export const marketplaceListingViewsTable = pgTable("marketplace_listing_views", {
  listingId: integer("listing_id").notNull().references(() => listingsTable.id, { onDelete: "cascade" }),
  visitorHash: text("visitor_hash").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [primaryKey({ columns: [table.listingId, table.visitorHash] })]);

export const marketplaceListingFavoritesTable = pgTable("marketplace_listing_favorites", {
  listingId: integer("listing_id").notNull().references(() => listingsTable.id, { onDelete: "cascade" }),
  memberId: text("member_id").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [primaryKey({ columns: [table.listingId, table.memberId] })]);

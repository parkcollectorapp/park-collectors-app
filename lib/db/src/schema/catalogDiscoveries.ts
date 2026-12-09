import { index, integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { collectorProfilesTable } from "./index";

export const catalogItemSubmissionsTable = pgTable("catalog_item_submissions", {
  id: text("id").primaryKey(),
  memberId: text("member_id").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  category: text("category").notNull(),
  itemName: text("item_name").notNull(),
  year: integer("year"),
  park: text("park").notNull(),
  visualDescription: text("visual_description").notNull().default(""),
  sourceTitle: text("source_title").notNull(),
  sourceUrl: text("source_url").notNull(),
  sourceSnippet: text("source_snippet").notNull().default(""),
  status: text("status").notNull().default("pending"),
  reviewNote: text("review_note").notNull().default(""),
  publishedItemId: text("published_item_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewedBy: text("reviewed_by"),
}, table => [
  index("catalog_item_submissions_status_created_idx").on(table.status, table.createdAt),
  index("catalog_item_submissions_member_created_idx").on(table.memberId, table.createdAt),
]);

export const referenceCatalogAdditionsTable = pgTable("reference_catalog_additions", {
  id: text("id").primaryKey(),
  category: text("category").notNull(),
  name: text("name").notNull(),
  year: integer("year"),
  resorts: text("resorts").array().notNull().default([]),
  location: text("location").notNull().default(""),
  releaseDate: text("release_date"),
  releaseStatus: text("release_status").notNull().default("available"),
  reportedOn: text("reported_on").notNull(),
  price: text("price"),
  notes: text("notes").notNull().default(""),
  imageUrl: text("image_url").notNull().default(""),
  imageCredit: text("image_credit").notNull().default(""),
  sourceUrl: text("source_url").notNull(),
  sourceTitle: text("source_title").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  index("reference_catalog_additions_category_created_idx").on(table.category, table.createdAt),
]);

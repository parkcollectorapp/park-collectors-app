import { index, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { collectorProfilesTable } from "./index";

export type ReferenceReleaseEvidence = {
  id: string;
  category: string;
  name: string;
  year: number | null;
  resorts: string[];
  location: string;
  releaseDate: string | null;
  releaseStatus: string | null;
  reportedOn: string;
  listingEvidence: boolean;
  price: string | null;
  notes: string;
  imageUrl: string;
  imageCredit: string;
  sourceUrl: string;
  sourceTitle: string;
  availability: string | null;
  additionalSources: { title: string; url: string; reportedOn: string }[];
  additionalImages: { url: string; caption: string; credit: string }[];
};

export const referenceReleaseReportsTable = pgTable("reference_release_reports", {
  id: text("id").primaryKey(),
  reporterId: text("reporter_id").references(() => collectorProfilesTable.id, { onDelete: "set null" }),
  itemId: text("item_id").notNull(),
  category: text("category").notNull(),
  issueType: text("issue_type").notNull(),
  details: text("details").notNull().default(""),
  evidence: jsonb("evidence").$type<ReferenceReleaseEvidence>().notNull(),
  status: text("status").notNull().default("pending"),
  reviewNote: text("review_note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewedBy: text("reviewed_by"),
}, table => [
  index("reference_release_reports_status_created_idx").on(table.status, table.createdAt),
  index("reference_release_reports_item_created_idx").on(table.category, table.itemId, table.createdAt),
  index("reference_release_reports_reporter_created_idx").on(table.reporterId, table.createdAt),
]);

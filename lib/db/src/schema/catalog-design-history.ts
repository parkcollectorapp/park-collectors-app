import { index, jsonb, pgTable, serial, text, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";

// Snapshots deliberately have no cascading references: later catalog edits
// must not rewrite or remove the evidence of an owner decision.
export type DesignHistoryRelease = {
  id: string;
  name: string;
  year: number;
  releaseDate: string | null;
  destination: string;
  park: string;
  previousCanonicalId: string;
  resultingCanonicalId?: string;
};

export const catalogDesignHistoryTable = pgTable("catalog_design_history", {
  id: serial("id").primaryKey(),
  confirmedBy: text("confirmed_by").notNull(),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }).notNull().defaultNow(),
  canonicalId: text("canonical_id").notNull(),
  releases: jsonb("releases").$type<DesignHistoryRelease[]>().notNull(),
}, (table) => [index("catalog_design_history_date_idx").on(table.confirmedAt, table.id)]);

export const insertCatalogDesignHistorySchema = createInsertSchema(catalogDesignHistoryTable).omit({ id: true });
export type CatalogDesignHistory = typeof catalogDesignHistoryTable.$inferSelect;
export type InsertCatalogDesignHistory = typeof catalogDesignHistoryTable.$inferInsert;

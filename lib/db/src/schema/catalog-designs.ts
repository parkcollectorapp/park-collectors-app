import { pgTable, text, timestamp, index } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { bucketsTable } from "./index";

// Membership only: the original release, photos, states and listings stay intact.
export const catalogDesignMembersTable = pgTable("catalog_design_members", {
  releaseId: text("release_id").primaryKey().references(() => bucketsTable.id, { onDelete: "restrict" }),
  canonicalId: text("canonical_id").notNull().references(() => bucketsTable.id, { onDelete: "restrict" }),
  confirmedBy: text("confirmed_by").notNull(),
  confirmedAt: timestamp("confirmed_at", { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index("catalog_design_canonical_idx").on(table.canonicalId)]);

export const insertCatalogDesignMemberSchema = createInsertSchema(catalogDesignMembersTable).omit({ confirmedAt: true });
export type CatalogDesignMember = typeof catalogDesignMembersTable.$inferSelect;
export type InsertCatalogDesignMember = typeof catalogDesignMembersTable.$inferInsert;

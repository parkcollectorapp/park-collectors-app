import {
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import { listingsTable, marketplaceOrdersTable } from "./index";

// Print-on-demand fulfillment for the two owner Printify tees. These tables
// are also created by the idempotent startup initializer
// (initializePrintifyFulfillment in the API server) so a Drizzle push and the
// initializer never disagree about the shape.
//
// printify_products: one row per marketplace listing that Printify fulfills.
// The mockup image and the captured US standard shipping rates live here
// because they are listing data (re-captured by the seed script when
// Printify prices change), not environment configuration.
export const printifyProductsTable = pgTable("printify_products", {
  listingId: integer("listing_id")
    .primaryKey()
    .references(() => listingsTable.id, { onDelete: "cascade" }),
  shopId: text("shop_id").notNull(),
  productId: text("product_id").notNull(),
  imageUrl: text("image_url").notNull(),
  shippingFirstCents: integer("shipping_first_cents").notNull(),
  shippingAdditionalCents: integer("shipping_additional_cents").notNull(),
});

// printify_variants: the size -> Printify variant id map for a listing.
// Printify variant ids are per product (size x color) and cannot be derived
// from the size label, so the seed step fetches them once from the Printify
// API and stores them here.
export const printifyVariantsTable = pgTable(
  "printify_variants",
  {
    listingId: integer("listing_id")
      .notNull()
      .references(() => listingsTable.id, { onDelete: "cascade" }),
    size: text("size").notNull(),
    variantId: integer("variant_id").notNull(),
    sort: integer("sort").notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.listingId, table.size] })],
);

// printify_orders: per-order fulfillment state for Printify orders. The
// size/variant/quantity are snapshotted at checkout time so a later variant
// map edit can never change what an already-paid order produces.
export const printifyOrdersTable = pgTable("printify_orders", {
  orderId: text("order_id")
    .primaryKey()
    .references(() => marketplaceOrdersTable.id, { onDelete: "cascade" }),
  printifyOrderId: text("printify_order_id").unique(),
  size: text("size").notNull(),
  variantId: integer("variant_id").notNull(),
  quantity: integer("quantity").notNull().default(1),
  status: text("status").notNull().default("awaiting_payment"),
  attempts: integer("attempts").notNull().default(0),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

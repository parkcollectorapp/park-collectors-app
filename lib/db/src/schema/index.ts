import {
  boolean,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

export * from "./catalog-designs";
export * from "./catalog-design-history";
export * from "./catalog-merge-backups";

export type ArchivedCatalogRelease = {
  id: string;
  name: string;
  year: number;
  releaseDate: string | null;
  destination: string;
  park: string;
  notes: string;
  datePrecision: string;
};

export const bucketsTable = pgTable("buckets", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  year: integer("year").notNull(),
  releaseDate: date("release_date", { mode: "string" }),
  datePrecision: text("date_precision").notNull().default("day"),
  destination: text("destination").notNull(),
  park: text("park").notNull(),
  notes: text("notes").notNull().default(""),
  verification: text("verification"),
  characters: text("characters").array().notNull().default([]),
  seasons: text("seasons").array().notNull().default([]),
  festivals: text("festivals").array().notNull().default([]),
  owned: boolean("owned").notNull().default(false),
  imageUrl: text("image_url"),
  originalPrice: text("original_price"),
  rareFact: text("rare_fact"),
  releaseHistory: jsonb("release_history").$type<ArchivedCatalogRelease[]>().notNull().default([]),
});

export const collectorProfilesTable = pgTable("collector_profiles", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone").notNull(),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  // Assigned once, in collector-profile creation order, under an enrollment lock.
  memberNumber: integer("member_number").unique(),
  foundingMember: boolean("founding_member").notNull().default(false),
  stripeCustomerId: text("stripe_customer_id").unique(),
  shareCollection: boolean("share_collection").notNull().default(false),
  showContact: boolean("show_contact").notNull().default(false),
  releaseEmails: boolean("release_emails").notNull().default(true),
  groupConfirmed: boolean("group_confirmed").notNull().default(false),
});

// A persistent high-water mark: deleting a profile never reopens a founding spot.
export const membershipEnrollmentTable = pgTable("membership_enrollment", {
  id: text("id").primaryKey(),
  lastNumber: integer("last_number").notNull().default(0),
});

export const contributionUploadsTable = pgTable("contribution_uploads", {
  id: text("id").primaryKey(),
  memberId: text("member_id").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  objectPath: text("object_path").notNull(),
  contentType: text("content_type").notNull(),
  size: integer("size").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
});

export const bucketContributionsTable = pgTable("bucket_contributions", {
  id: serial("id").primaryKey(),
  bucketId: text("bucket_id").notNull().references(() => bucketsTable.id, { onDelete: "cascade" }),
  memberId: text("member_id").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  information: text("information").notNull().default(""),
  photoPath: text("photo_path"),
  status: text("status").notNull().default("pending"),
  reviewNote: text("review_note").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewedBy: text("reviewed_by"),
});

export const bucketStatesTable = pgTable(
  "bucket_states",
  {
    memberId: text("member_id")
      .notNull()
      .references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
    bucketId: text("bucket_id")
      .notNull()
      .references(() => bucketsTable.id, { onDelete: "cascade" }),
    owned: boolean("owned").notNull().default(false),
    wishlisted: boolean("wishlisted").notNull().default(false),
    purchasePrice: numeric("purchase_price", { precision: 10, scale: 2 }),
    purchaseLocation: text("purchase_location"),
    memory: text("memory"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.memberId, table.bucketId] })],
);

export const bucketRatingsTable = pgTable(
  "bucket_ratings",
  {
    memberId: text("member_id")
      .notNull()
      .references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
    bucketId: text("bucket_id")
      .notNull()
      .references(() => bucketsTable.id, { onDelete: "cascade" }),
    designAppeal: integer("design_appeal"),
    overallAssessment: integer("overall_assessment"),
    rarityLimitedProduction: integer("rarity_limited_production"),
    interactiveFeatures: integer("interactive_features"),
    collectorValuePotential: integer("collector_value_potential"),
    rating: integer("rating"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [primaryKey({ columns: [table.memberId, table.bucketId] })],
);

export const bucketMarketValuesTable = pgTable(
  "bucket_market_values",
  {
    id: serial("id").primaryKey(),
    bucketId: text("bucket_id")
      .notNull()
      .unique()
      .references(() => bucketsTable.id, { onDelete: "cascade" }),
    low: numeric("low", { precision: 10, scale: 2 }).notNull(),
    high: numeric("high", { precision: 10, scale: 2 }).notNull(),
    currency: text("currency").notNull().default("USD"),
    sourceName: text("source_name").notNull(),
    sourceUrl: text("source_url").notNull(),
    method: text("method").notNull(),
    observedSales: integer("observed_sales"),
    asOf: date("as_of", { mode: "string" }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
);

export const listingsTable = pgTable("listings", {
  id: serial("id").primaryKey(),
  bucketId: text("bucket_id")
    .notNull()
    .references(() => bucketsTable.id, { onDelete: "cascade" }),
  memberId: text("member_id")
    .notNull()
    .references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  price: numeric("price", { precision: 10, scale: 2 }).notNull().default("0"),
  shippingPrice: numeric("shipping_price", { precision: 10, scale: 2 }).notNull().default("0"),
  status: text("status").notNull().default("listed"),
  condition: text("condition").notNull(),
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sellerPayoutAccountsTable = pgTable("seller_payout_accounts", {
  memberId: text("member_id").primaryKey().references(() => collectorProfilesTable.id),
  stripeAccountId: text("stripe_account_id").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const marketplaceOrdersTable = pgTable("marketplace_orders", {
  id: text("id").primaryKey(),
  listingId: integer("listing_id").references(() => listingsTable.id, { onDelete: "set null" }),
  buyerId: text("buyer_id").notNull().references(() => collectorProfilesTable.id),
  sellerId: text("seller_id").notNull().references(() => collectorProfilesTable.id),
  bucketId: text("bucket_id").notNull(),
  bucketName: text("bucket_name").notNull(),
  sellerAccountId: text("seller_account_id").notNull(),
  state: text("state").notNull().default("listed"),
  itemCents: integer("item_cents").notNull(),
  shippingCents: integer("shipping_cents").notNull(),
  grossCents: integer("gross_cents").notNull(),
  feeCents: integer("fee_cents").notNull(),
  netCents: integer("net_cents").notNull(),
  checkoutSessionId: text("checkout_session_id").unique(),
  paymentIntentId: text("payment_intent_id").unique(),
  chargeId: text("charge_id").unique(),
  transferId: text("transfer_id").unique(),
  refundId: text("refund_id").unique(),
  carrier: text("carrier"),
  trackingNumber: text("tracking_number"),
  shippingDetails: jsonb("shipping_details"),
  deliveryConfirmedBy: text("delivery_confirmed_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  shippedAt: timestamp("shipped_at", { withTimezone: true }),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  releasedAt: timestamp("released_at", { withTimezone: true }),
  refundedAt: timestamp("refunded_at", { withTimezone: true }),
});

export const releaseAlertDeliveriesTable = pgTable(
  "release_alert_deliveries",
  {
    id: serial("id").primaryKey(),
    memberId: text("member_id")
      .notNull()
      .references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
    bucketId: text("bucket_id")
      .notNull()
      .references(() => bucketsTable.id, { onDelete: "cascade" }),
    status: text("status").notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    // NULL on legacy queue rows: those deliveries must never send automatically.
    newDesignConfirmedAt: timestamp("new_design_confirmed_at", { withTimezone: true }),
    newDesignConfirmedBy: text("new_design_confirmed_by"),
    confirmedDesignReleaseIds: text("confirmed_design_release_ids").array(),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("release_alert_member_bucket_unique").on(
      table.memberId,
      table.bucketId,
    ),
  ],
);

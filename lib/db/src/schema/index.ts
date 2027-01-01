export * from "./memberAccountControls";
export * from './releaseRequests';
import {
  boolean,
  check,
  date,
  integer,
  index,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";
export * from "./listingWithdrawals";
export * from "./memberUsage";
export * from "./memberAppFeedback";
export * from "./accountDeletion";
export * from "./reviewerAccess";
export * from "./referenceCollections";
export * from "./catalogDiscoveries";
export * from "./referenceReleaseReports";
export * from "./releaseResearch";
export * from "./ownerDailyReports";
export * from "./marketplaceOffers";
export * from "./marketplaceBundleLinks";
export * from "./listingEngagement";
export * from "./supportMessages";
export * from "./printify";

export const referralCodesTable = pgTable("referral_codes", {
  memberId: text("member_id").primaryKey(),
  code: text("code").notNull().unique(),
});

// Financial reward ledger is retained independently of profile deletion.
export const memberReferralsTable = pgTable("member_referrals", {
  referredId: text("referred_id").primaryKey(),
  referrerId: text("referrer_id").notNull(),
  emailHash: text("email_hash").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  invoiceId: text("invoice_id").unique(),
  qualifiedAt: timestamp("qualified_at", { withTimezone: true }),
  creditId: text("credit_id").unique(),
  creditedAt: timestamp("credited_at", { withTimezone: true }),
  retryAt: timestamp("retry_at", { withTimezone: true }),
  creditError: text("credit_error"),
}, t => [index("referrals_referrer_idx").on(t.referrerId)]);
import { sql } from "drizzle-orm";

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
  behindBucketStory: text("behind_bucket_story"),
  releaseHistory: jsonb("release_history").$type<ArchivedCatalogRelease[]>().notNull().default([]),
});

export const collectorProfilesTable = pgTable("collector_profiles", {
  emailMessages: boolean("email_messages").notNull().default(true),
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  memberType: text("member_type").$type<"Collector" | "Admirer" | "Disney Shopper">(),
  phone: text("phone").notNull(),
  joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  // Retained for owner signup notices and safe duplicate-account cleanup.
  memberNumber: integer("member_number").unique(),
  stripeCustomerId: text("stripe_customer_id").unique(),
  shareCollection: boolean("share_collection").notNull().default(true),
  collectionVisibilityInitializedAt: timestamp("collection_visibility_initialized_at", { withTimezone: true }),
  wishlistPrivate: boolean("wishlist_private").notNull().default(false),
  showContact: boolean("show_contact").notNull().default(false),
  releaseEmails: boolean("release_emails").notNull().default(true),
  groupConfirmed: boolean("group_confirmed").notNull().default(false),
  // Retired membership fields remain mapped only to preserve existing database
  // rows during schema publishing. Do not use these for access or billing logic.
  legacyFoundingMember: boolean("founding_member").notNull().default(false),
  legacyFreeAccessUntil: timestamp("free_access_until", { withTimezone: true }),
});

// The sponsor banner is provisioned by its route at startup; keep its schema
// declared here too so Drizzle pushes never mistake the live table for stale data.
export const ownerSponsorBannerTable = pgTable("owner_sponsor_banner", {
  id: text("id").primaryKey(),
  headline: text("headline").notNull().default(""),
  message: text("message").notNull().default(""),
  imageUrl: text("image_url").notNull().default(""),
  linkUrl: text("link_url").notNull().default(""),
  linkLabel: text("link_label").notNull().default("Learn more"),
  active: boolean("active").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  videoUrl: text("video_url").notNull().default(""),
}, table => [
  check("owner_sponsor_banner_id_check", sql`${table.id} = 'primary'`),
]);

// Historical membership receipts are retained for owner reporting; the app no
// longer creates new membership purchases.
export const membershipAccessPurchasesTable = pgTable("membership_access_purchases", {
  checkoutSessionId: text("checkout_session_id").primaryKey(),
  memberId: text("member_id").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  plan: text("plan").notNull(),
  stripePriceId: text("stripe_price_id").notNull(),
  amountCents: integer("amount_cents").notNull(),
  paidAt: timestamp("paid_at", { withTimezone: true }).notNull(),
  accessStartsAt: timestamp("access_starts_at", { withTimezone: true }).notNull(),
  accessUntil: timestamp("access_until", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("membership_access_member_until_idx").on(t.memberId, t.accessUntil)]);

// Private acceptance evidence; never included in member directory responses.
export const memberPolicyAcceptancesTable = pgTable("member_policy_acceptances", {
  memberId: text("member_id").primaryKey().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  policyVersion: text("policy_version").notNull(),
  policyText: text("policy_text").notNull(),
  policySha256: text("policy_sha256").notNull(),
  signature: text("signature").notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
});

export const memberTermsAcceptancesTable = pgTable("member_terms_acceptances", {
  memberId: text("member_id").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  termsVersion: text("terms_version").notNull(),
  // Historical records remain intact; only a new affirmative acceptance sets this.
  arbitrationVersion: text("arbitration_version"),
  termsSnapshot: text("terms_snapshot").notNull(),
  termsSha256: text("terms_sha256").notNull(),
  signature: text("signature").notNull(),
  acceptedAt: timestamp("accepted_at", { withTimezone: true }).notNull().defaultNow(),
  arbitrationOptedOutAt: timestamp("arbitration_opted_out_at", { withTimezone: true }),
  arbitrationOptoutNotice: text("arbitration_optout_notice"),
}, table => [primaryKey({ columns: [table.memberId, table.termsVersion] })]);

// Only newly completed profiles get a row; existing members are never backfilled.
export const memberWelcomesTable = pgTable("member_welcomes", {
  memberId: text("member_id").primaryKey().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  message: text("message").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  dismissedAt: timestamp("dismissed_at", { withTimezone: true }),
  emailSentAt: timestamp("email_sent_at", { withTimezone: true }),
  status: text("status").notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  firstAttemptAt: timestamp("first_attempt_at", { withTimezone: true }),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
  lastError: text("last_error"),
});

// Enqueued only in the transaction that creates a new completed profile.
export const memberSignupNotificationsTable = pgTable("member_signup_notifications", {
  memberId: text("member_id").primaryKey().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  status: text("status").notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  firstAttemptAt: timestamp("first_attempt_at", { withTimezone: true }),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
  lastError: text("last_error"),
});

// Retained sequence for member numbers used in owner notices and account cleanup.
export const membershipEnrollmentTable = pgTable("membership_enrollment", {
  id: text("id").primaryKey(),
  lastNumber: integer("last_number").notNull().default(0),
});

export const contributionUploadsTable = pgTable("contribution_uploads", {
  id: text("id").primaryKey(),
  memberId: text("member_id").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  purpose: text("purpose").notNull().default("contribution"),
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
  quantityAvailable: integer("quantity_available").notNull().default(1),
  bundleEligible: boolean("bundle_eligible").notNull().default(true),
  // 'seller_ship' (default) | 'printify'. Every Printify fulfillment branch in
  // the marketplace keys off this flag and nothing else, so only listings the
  // seed marks 'printify' change behavior.
  fulfillmentType: text("fulfillment_type").notNull().default("seller_ship"),
  inventoryVersion: integer("inventory_version").notNull().default(1),
  id: serial("id").primaryKey(),
  productCategory: text("product_category").notNull().default("bucket"),
  saleUnit: text("sale_unit").notNull().default("single"),
  itemCount: integer("item_count").notNull().default(1),
  itemTitle: text("item_title"),
  listingTitle: text("listing_title"),
  park: text("park"),
  referenceItemId: text("reference_item_id"),
  photoSource: text("photo_source").notNull().default("catalog"),
  photoIds: jsonb("photo_ids").$type<string[]>().notNull().default([]),
  bucketId: text("bucket_id")
    .references(() => bucketsTable.id, { onDelete: "cascade" }),
  memberId: text("member_id")
    .notNull()
    .references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  price: numeric("price", { precision: 10, scale: 2 }).notNull().default("0"),
  shippingPrice: numeric("shipping_price", { precision: 10, scale: 2 }).notNull().default("0"),
  sellerZip: text("seller_zip"),
  packageWeightOz: numeric("package_weight_oz", { precision: 8, scale: 2 }),
  status: text("status").notNull().default("listed"),
  reviewStatus: text("review_status").notNull().default("pending"),
  reviewNote: text("review_note").notNull().default(""),
  reviewVersion: integer("review_version").notNull().default(1),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  reviewedBy: text("reviewed_by"),
  condition: text("condition").notNull(),
  notes: text("notes").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const bucketAnnouncementLogTable = pgTable("bucket_announcement_log", {
  id: serial("id").primaryKey(),
  source: text("source").notNull(),
  articleUrl: text("article_url").notNull(),
  articleTitle: text("article_title").notNull(),
  bucketName: text("bucket_name"),
  normalizedName: text("normalized_name"),
  retailPriceCents: integer("retail_price_cents"),
  listingPriceCents: integer("listing_price_cents"),
  bucketId: text("bucket_id").references(() => bucketsTable.id, { onDelete: "set null" }),
  listingId: integer("listing_id").references(() => listingsTable.id, { onDelete: "set null" }),
  status: text("status").notNull(),
  detail: text("detail").notNull().default(""),
  detectedAt: timestamp("detected_at", { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  uniqueIndex("bucket_announcement_log_article_url_uq").on(table.articleUrl),
  index("bucket_announcement_log_name_idx").on(table.normalizedName),
  index("bucket_announcement_log_detected_idx").on(table.detectedAt),
  check("bucket_announcement_log_status_check", sql`${table.status} IN ('seen','published','skipped_not_new','skipped_rerelease','skipped_duplicate','price_pending','error')`),
]);

export const bucketAnnouncementRunsTable = pgTable("bucket_announcement_runs", {
  id: text("id").primaryKey(),
  startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  summary: jsonb("summary").$type<Record<string, unknown>>(),
}, table => [index("bucket_announcement_runs_started_idx").on(table.startedAt)]);

export const sellerPayoutAccountsTable = pgTable("seller_payout_accounts", {
  memberId: text("member_id").primaryKey().references(() => collectorProfilesTable.id),
  stripeAccountId: text("stripe_account_id").notNull().unique(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const sellerShippingProfilesTable = pgTable("seller_shipping_profiles", {
  memberId: text("member_id").primaryKey().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  returnAddress: jsonb("return_address").$type<Record<string, string>>().notNull(),
  parcel: jsonb("parcel").$type<{ weightOz: number; length: number; width: number; height: number }>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export * from "./orderDeliveryIssues";

export const marketplaceOrdersTable = pgTable("marketplace_orders", {
  stockReserved: boolean("stock_reserved").notNull().default(false),
  bundleItems: jsonb("bundle_items").$type<Array<{
    listingId:number;bucketId:string|null;title:string;amountCents:number;
    productCategory:string;saleUnit:string;itemCount:number;reviewVersion:number;quantity?:number;
  }>>().notNull().default([]),
  bundleDiscountCents: integer("bundle_discount_cents").notNull().default(0),
  id: text("id").primaryKey(),
  listingId: integer("listing_id").references(() => listingsTable.id, { onDelete: "set null" }),
  buyerId: text("buyer_id").references(() => collectorProfilesTable.id),
  buyerEmail: text("buyer_email"),
  sellerId: text("seller_id").notNull().references(() => collectorProfilesTable.id),
  bucketId: text("bucket_id").notNull(),
  bucketName: text("bucket_name").notNull(),
  sellerAccountId: text("seller_account_id").notNull(),
  state: text("state").notNull().default("listed"),
  itemCents: integer("item_cents").notNull(),
  shippingCents: integer("shipping_cents").notNull(),
  grossCents: integer("gross_cents").notNull(),
  feeCents: integer("fee_cents").notNull(),
  platformFeeCents: integer("platform_fee_cents"),
  processingFeeCents: integer("processing_fee_cents"),
  feeModel: text("fee_model"),
  quantity: integer("quantity").notNull().default(1),
  shippingQuote: jsonb("shipping_quote").$type<Record<string, unknown>>(),
  netCents: integer("net_cents").notNull(),
  checkoutSessionId: text("checkout_session_id").unique(),
  paymentIntentId: text("payment_intent_id").unique(),
  chargeId: text("charge_id").unique(),
  transferId: text("transfer_id").unique(),
  refundId: text("refund_id").unique(),
  carrier: text("carrier"),
  trackingNumber: text("tracking_number"),
  trackingCheckedAt: timestamp("tracking_checked_at", { withTimezone: true }),
  labelState: text("label_state"),
  labelShipmentId: text("label_shipment_id"),
  labelQuote: jsonb("label_quote"),
  labelRateId: text("label_rate_id"),
  labelUrl: text("label_url"),
  labelPurchasedAt: timestamp("label_purchased_at", { withTimezone: true }),
  postageCents: integer("postage_cents").notNull().default(0),
  labelMessage: text("label_message"),
  shippingDetails: jsonb("shipping_details"),
  deliveryConfirmedBy: text("delivery_confirmed_by"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  paidAt: timestamp("paid_at", { withTimezone: true }),
  shippedAt: timestamp("shipped_at", { withTimezone: true }),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
  releasedAt: timestamp("released_at", { withTimezone: true }),
  manualArchivedAt: timestamp("manual_archived_at", { withTimezone: true }),
  manualArchivedBy: text("manual_archived_by").references(() => collectorProfilesTable.id),
  refundedAt: timestamp("refunded_at", { withTimezone: true }),
  fulfillmentPolicy: text("fulfillment_policy"),
  shipBy: timestamp("ship_by", { withTimezone: true }),
  cancellationReason: text("cancellation_reason"),
  deadlineRetryAt: timestamp("deadline_retry_at", { withTimezone: true }),
  deadlineError: text("deadline_error"),
  cancellationFeeCents: integer("cancellation_fee_cents").notNull().default(0),
  payoutDeductionCents: integer("payout_deduction_cents").notNull().default(0),
  payoutNetCents: integer("payout_net_cents"),
});

// Keep an immutable record whenever an owner changes which seller fulfills and
// receives the eventual payout for an unpaid, unshipped marketplace order.
export const marketplaceOrderReassignmentsTable = pgTable("marketplace_order_reassignments", {
  id: text("id").primaryKey(),
  orderId: text("order_id").notNull().references(() => marketplaceOrdersTable.id),
  previousSellerId: text("previous_seller_id").notNull().references(() => collectorProfilesTable.id),
  newSellerId: text("new_seller_id").notNull().references(() => collectorProfilesTable.id),
  previousStripeAccountId: text("previous_stripe_account_id").notNull(),
  newStripeAccountId: text("new_stripe_account_id").notNull(),
  changedBy: text("changed_by").notNull().references(() => collectorProfilesTable.id),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  index("marketplace_order_reassignments_order_idx").on(table.orderId, table.createdAt),
  index("marketplace_order_reassignments_previous_seller_idx").on(table.previousSellerId, table.createdAt),
  index("marketplace_order_reassignments_new_seller_idx").on(table.newSellerId, table.createdAt),
]);

export const marketplaceGuestAccessTable = pgTable("marketplace_guest_access", {
  tokenHash: text("token_hash").primaryKey(),
  orderId: text("order_id").notNull().references(() => marketplaceOrdersTable.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [index("marketplace_guest_access_order_idx").on(table.orderId)]);

export const cancellationFeeAllocationsTable = pgTable("cancellation_fee_allocations", {
  feeOrderId: text("fee_order_id").notNull().references(() => marketplaceOrdersTable.id),
  payoutOrderId: text("payout_order_id").notNull().references(() => marketplaceOrdersTable.id),
  amountCents: integer("amount_cents").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  settledAt: timestamp("settled_at", { withTimezone: true }),
  voidedAt: timestamp("voided_at", { withTimezone: true }),
}, table => [
  primaryKey({ columns: [table.feeOrderId, table.payoutOrderId] }),
  check("cancellation_allocation_positive", sql`${table.amountCents} > 0`),
  check("cancellation_allocation_distinct_orders", sql`${table.feeOrderId} <> ${table.payoutOrderId}`),
  index("cancellation_allocations_payout_idx").on(table.payoutOrderId),
]);

export const sellerReviewsTable = pgTable("seller_reviews", {
  id: text("id").primaryKey(),
  orderId: text("order_id").notNull().unique().references(() => marketplaceOrdersTable.id, { onDelete: "cascade" }),
  buyerId: text("buyer_id").references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  sellerId: text("seller_id").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  rating: integer("rating").notNull(),
  comment: text("comment").notNull().default(""),
  isAutomatic: boolean("is_automatic").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [
  index("seller_reviews_seller_created_idx").on(table.sellerId, table.createdAt),
  check("seller_reviews_rating_check", sql`${table.rating} between 1 and 5`),
  check("seller_reviews_comment_check", sql`length(${table.comment}) <= 2000`),
  check("seller_reviews_not_self_check", sql`${table.buyerId} <> ${table.sellerId}`),
]);

export const marketplaceEmailDeliveriesTable = pgTable("marketplace_email_deliveries", {
  id: text("id").primaryKey(),
  orderId: text("order_id").notNull().references(() => marketplaceOrdersTable.id, { onDelete: "cascade" }),
  memberId: text("member_id").references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  event: text("event").notNull(),
  recipientRole: text("recipient_role").notNull(),
  email: text("email").notNull(),
  message: jsonb("message").$type<{ subject: string; text: string; html: string }>().notNull(),
  status: text("status").notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  firstAttemptAt: timestamp("first_attempt_at", { withTimezone: true }),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).notNull().defaultNow(),
  lockedAt: timestamp("locked_at", { withTimezone: true }),
  sentAt: timestamp("sent_at", { withTimezone: true }),
  providerId: text("provider_id"),
  lastError: text("last_error"),
}, table => [index("marketplace_email_queue_idx").on(table.status, table.nextAttemptAt)]);

// VAPID keys are generated by the server, never returned or logged except the public key.
export const memberPushKeysTable = pgTable("member_push_keys", {
  id: text("id").primaryKey(),
  publicKey: text("public_key").notNull(),
  privateKey: text("private_key").notNull(),
});
export const memberPushSubscriptionsTable = pgTable("member_push_subscriptions", {
  id: text("id").primaryKey(),
  memberId: text("member_id").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("member_push_owner_idx").on(t.memberId)]);
export const memberNotificationEventsTable = pgTable("member_notification_events", {
  id: text("id").primaryKey(),
  memberId: text("member_id").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  sourceId: text("source_id").notNull(),
  threadId: text("thread_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  readAt: timestamp("read_at", { withTimezone: true }),
  emailStatus: text("email_status").notNull().default("pending"),
  emailFirstAttempt: timestamp("email_first_attempt", { withTimezone: true }),
  emailNextAttempt: timestamp("email_next_attempt", { withTimezone: true }).notNull().defaultNow(),
  emailSentAt: timestamp("email_sent_at", { withTimezone: true }),
  emailProviderId: text("email_provider_id"),
  emailError: text("email_error"),
  pushQueued: boolean("push_queued").notNull().default(false),
}, t => [
  index("member_notification_email_idx").on(t.emailStatus,t.emailNextAttempt),
  index("member_notification_owner_read_idx").on(t.memberId,t.readAt),
]);
export const memberPushDeliveriesTable = pgTable("member_push_deliveries", {
  id: text("id").primaryKey(),
  eventId: text("event_id").notNull().references(() => memberNotificationEventsTable.id, { onDelete: "cascade" }),
  subscriptionId: text("subscription_id").notNull().references(() => memberPushSubscriptionsTable.id, { onDelete: "cascade" }),
  status: text("status").notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  nextAttempt: timestamp("next_attempt", { withTimezone: true }).notNull().defaultNow(),
  lastError: text("last_error"),
}, t => [index("member_push_delivery_idx").on(t.status,t.nextAttempt)]);

export const memberConversationsTable = pgTable("member_conversations", {
  id: text("id").primaryKey(),
  memberOne: text("member_one").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  memberTwo: text("member_two").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  readOne: integer("read_one").notNull().default(0),
  readTwo: integer("read_two").notNull().default(0),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [uniqueIndex("member_conversation_pair").on(t.memberOne, t.memberTwo)]);

export const memberMessagesTable = pgTable("member_messages", {
  id: serial("id").primaryKey(),
  conversationId: text("conversation_id").notNull().references(() => memberConversationsTable.id, { onDelete: "cascade" }),
  senderId: text("sender_id").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  body: text("body").notNull(),
  clientNonce: text("client_nonce").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [
  index("member_messages_thread").on(t.conversationId, t.id),
  uniqueIndex("member_message_retry").on(t.conversationId, t.senderId, t.clientNonce),
]);

export const memberBlocksTable = pgTable("member_blocks", {
  blockerId: text("blocker_id").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  blockedId: text("blocked_id").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [primaryKey({ columns: [t.blockerId, t.blockedId] })]);

export const memberChatReportsTable = pgTable("member_chat_reports", {
  id: serial("id").primaryKey(),
  conversationId: text("conversation_id").notNull().references(() => memberConversationsTable.id, { onDelete: "cascade" }),
  reporterId: text("reporter_id").notNull().references(() => collectorProfilesTable.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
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

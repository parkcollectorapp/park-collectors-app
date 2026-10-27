import type Stripe from "stripe";

// Hosted Checkout automatically uses the account's Dashboard payment-method
// configuration when no allowed/payment_method_types whitelist is provided.
// That includes cards, Apple Pay, Google Pay, and Cash App Pay for eligible
// customers when enabled in Stripe (Cash App Pay requires US/USD eligibility).
// Do not pass PaymentIntent's automatic_payment_methods to Checkout Sessions:
// omission of the method whitelist is Checkout's dynamic-method integration.
export const HOSTED_CHECKOUT_OPTIONS = {
  // This API version names the hosted UI "hosted_page"; the older "hosted"
  // alias remains in SDK types but is rejected by the Stripe API.
  ui_mode: "hosted_page",
} as const satisfies Pick<Stripe.Checkout.SessionCreateParams, "ui_mode">;

// One-time purchases may use Afterpay/Clearpay (afterpay_clearpay), Klarna
// (klarna), and Zip (zip), alongside the existing cards/wallets. With no
// whitelist, Stripe includes them dynamically once enabled and eligible.
export const MARKETPLACE_CHECKOUT_OPTIONS = { ...HOSTED_CHECKOUT_OPTIONS };

export const MEMBERSHIP_PAYMENT_METHOD_POLICY = "membership-wallets-only";
export const MEMBERSHIP_CHECKOUT_OPTIONS = {
  ...HOSTED_CHECKOUT_OPTIONS,
  // Exclude all currently supported BNPL providers, not just those requested
  // for the marketplace. Klarna can otherwise appear on subscription Checkout.
  excluded_payment_method_types: [
    "affirm", "afterpay_clearpay", "alma", "billie", "klarna",
    "scalapay", "sequra", "sunbit", "zip",
  ],
} satisfies Pick<Stripe.Checkout.SessionCreateParams, "ui_mode" | "excluded_payment_method_types">;

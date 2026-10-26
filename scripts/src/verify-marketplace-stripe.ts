import Stripe from "stripe";

// Sandbox-only connectivity probe. No collector profiles or catalog rows are
// created. All temporary Connect/session resources are cleaned up in finally.
if (!process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_")) {
  console.log(JSON.stringify({ testMode: false, skipped: "Test-mode Stripe secret required; no resources created." }));
  process.exit(0);
}
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, { timeout: 15000, maxNetworkRetries: 1 });
let accountId: string | undefined, sessionId: string | undefined;
const report: Record<string, unknown> = { testMode: true };
try {
  if (process.argv.includes("--cleanup-only")) throw Object.assign(new Error("Cleanup only"), { cleanupOnly: true });
  const platform = await stripe.accounts.retrieve(null);
  report.platformRetrieved = true;
  report.platformManualPayouts = platform.settings?.payouts?.schedule?.interval === "manual";
  try {
  const account = await stripe.accounts.create({
    type: "express", country: platform.country ?? "US",
    email: "isolated-marketplace-probe@example.invalid",
    capabilities: { transfers: { requested: true } }, metadata: { purpose: "isolated-marketplace-verification" },
  });
  accountId = account.id;
  report.expressAccountCreated = true;
  const link = await stripe.accountLinks.create({ account: account.id, type: "account_onboarding",
    return_url: "https://example.com/return", refresh_url: "https://example.com/refresh" });
  report.onboardingLinkCreated = !!link.url;
  } catch (error) {
    const e = error as { type?: string; code?: string; message?: string };
    report.connectFailure = { type: e.type, code: e.code, message: e.message };
  }
  const session = await stripe.checkout.sessions.create({
    mode: "payment", allowed_payment_method_types: ["card"],
    metadata: { purpose: "isolated-marketplace-verification" },
    payment_intent_data: { transfer_group: `probe-${Date.now()}` },
    shipping_address_collection: { allowed_countries: [(platform.country ?? "US") as "US"] },
    line_items: [
      { price_data: { currency: "usd", unit_amount: 10000, product_data: { name: "Isolated marketplace test item" } }, quantity: 1 },
      { price_data: { currency: "usd", unit_amount: 1000, product_data: { name: "Shipping" } }, quantity: 1 },
    ],
    success_url: "https://example.com/success", cancel_url: "https://example.com/cancel",
  });
  sessionId = session.id;
  report.checkoutSessionCreated = !!session.url;
  report.checkoutGrossCents = session.amount_total;
  report.expectedFeeCents = 550;
  report.expectedNetCents = 10450;
  report.note = "No payment/transfer performed by this probe; Express identity/bank onboarding requires completion in Stripe.";
} catch (error) {
  const e = error as { type?: string; code?: string; message?: string; cleanupOnly?: boolean };
  if (!e.cleanupOnly) report.failure = { type: e.type, code: e.code, message: e.message };
} finally {
  if (sessionId) {
    try { await stripe.checkout.sessions.expire(sessionId); report.checkoutExpired = true; }
    catch { report.checkoutExpired = false; }
  }
  if (accountId) {
    try { await stripe.accounts.del(accountId); report.expressAccountDeleted = true; }
    catch { report.expressAccountDeleted = false; }
  }
  try {
    let archivedProducts = 0, archivedPrices = 0, retainedInlineProducts = 0;
    const recent = await stripe.checkout.sessions.list({ limit: 100, created: { gte: Math.floor(Date.now() / 1000) - 3600 } });
    for (const session of recent.data.filter(session => session.metadata?.purpose === "isolated-marketplace-verification")) {
      if (session.status === "open") await stripe.checkout.sessions.expire(session.id);
      const lines = await stripe.checkout.sessions.listLineItems(session.id, { limit: 100 });
      for (const line of lines.data) if (line.price) {
        if (line.price.active) { await stripe.prices.update(line.price.id, { active: false }); archivedPrices++; }
        const product = typeof line.price.product === "string" ? line.price.product : line.price.product.id;
        try { await stripe.products.update(product, { active: false }); archivedProducts++; }
        catch (error) {
          if ((error as Error).message.includes("created by Stripe automatically")) retainedInlineProducts++;
          else throw error;
        }
      }
    }
    report.testProductsArchived = archivedProducts;
    report.testPricesArchived = archivedPrices;
    report.retainedStripeGeneratedInlineProducts = retainedInlineProducts;
    report.cleanupNote = "No open checkout remains. Stripe retains expired Checkout/session history; Stripe-generated inline products cannot be archived (Stripe only permits metadata updates). No collector profiles or real member data were created or changed.";
  } catch (error) { report.cleanupFailure = (error as Error).message; }
  console.log(JSON.stringify(report, null, 2));
}

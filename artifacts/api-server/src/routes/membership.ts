import { Router, type Request, type Response } from "express";
import { bucketsTable, collectorProfilesTable, db, pool } from "@workspace/db";
import { eq } from "drizzle-orm";
import { currentUserId } from "../lib/collectorAccess";
import { getMembership } from "../lib/membershipAccess";
import { FREE_YEAR_LIMIT, freeYearSpotsLeft } from "../lib/membershipPolicy";
import { getStripeClient, getStripeSync, stripeReady } from "../stripeClient";
import { MEMBERSHIP_CHECKOUT_OPTIONS, MEMBERSHIP_PAYMENT_METHOD_POLICY } from "../lib/checkoutPaymentMethods";
import { loadCatalogDesigns } from "../lib/catalogDesignStore";
import { deliverReferralCredits } from "../lib/referrals";

const router = Router();
router.use("/membership", (_req, res, next) => {
  res.setHeader("Cache-Control","private, no-store"); next();
});

function appOrigin(req: Request) {
  // Only known configured app origins may receive Checkout/portal redirects.
  const domains = [process.env.REPLIT_DOMAINS, process.env.REPLIT_DEV_DOMAIN]
    .filter(Boolean).flatMap(value => value!.split(",")).map(value => `https://${value.trim()}`);
  if (process.env.POPCORN_APP_URL) domains.push(new URL(process.env.POPCORN_APP_URL).origin);
  const origin = req.get("origin");
  if (!origin || !domains.includes(origin)) throw new Error("Use Checkout from the app's configured URL.");
  return origin;
}

async function billingMember(req: Request, res: Response) {
  const id = currentUserId(req);
  if (!id) { res.status(401).json({error:"Sign in is required."}); return null; }
  const [profile] = await db.select().from(collectorProfilesTable).where(eq(collectorProfilesTable.id,id));
  if (!profile?.groupConfirmed) {
    res.status(403).json({error:"Complete your collector profile first."}); return null;
  }
  return profile;
}

router.get("/membership/status", async (_req, res) => {
  const [{ rows: [row] }, { groupCatalogRecords }, catalogRows] = await Promise.all([
    pool.query(`SELECT (SELECT count(*)::int FROM collector_profiles) AS count,
      COALESCE((SELECT last_number FROM membership_enrollment WHERE id='collectors'),0) AS last`),
    loadCatalogDesigns(),
    db.select().from(bucketsTable),
  ]);
  res.json({profileCount:row.count,freeYearLimit:FREE_YEAR_LIMIT,
    freeYearSpotsLeft:freeYearSpotsLeft(row.last),monthlyPrice:"$4.99",checkoutAvailable:stripeReady(),catalogCount:groupCatalogRecords(catalogRows).length});
});

router.get("/membership/me", async (req,res) => {
  const profile = await billingMember(req,res);
  if (!profile) return;
  res.json(await getMembership(profile.id));
});

router.post("/membership/checkout", async (req,res) => {
  const profile = await billingMember(req,res);
  if (!profile) return;
  if (!stripeReady()) { res.status(503).json({error:"Subscriptions opening shortly."}); return; }
  const origin = appOrigin(req);
  const membership = await getMembership(profile.id);
  if (membership?.hasAccess) { res.status(409).json({error:"Your membership already has access."}); return; }
  const stripe = getStripeClient();
  const client = await pool.connect();
  try {
    await client.query("SELECT pg_advisory_lock(hashtextextended($1,0))",[`checkout:${profile.id}`]);
    await client.query("BEGIN");
    const { rows:[stored] } = await client.query("SELECT stripe_customer_id FROM collector_profiles WHERE id=$1",[profile.id]);
    let customerId = stored.stripe_customer_id as string | null;
    if (!customerId) {
      const customer = await stripe.customers.create({
        email:profile.email, name:profile.name,metadata:{collectorProfileId:profile.id},
      },{idempotencyKey:`collector-customer:${profile.id}`});
      customerId = customer.id;
      await client.query("UPDATE collector_profiles SET stripe_customer_id=$2 WHERE id=$1",[profile.id,customerId]);
    }
    // Commit the reference before Checkout can complete and deliver a webhook.
    await client.query("COMMIT");
    // Banked referral months reduce future membership invoices, including
    // the first subscription invoice when Stripe applies its customer credit.
    await deliverReferralCredits(client,stripe,profile.id);
    const price = await stripe.prices.retrieve(process.env.STRIPE_PRICE_ID!);
    if (!price.active || price.unit_amount !== 499 || price.currency !== "usd" ||
        price.recurring?.interval !== "month" || price.recurring.interval_count !== 1) {
      res.status(503).json({error:"Subscriptions opening shortly."}); return;
    }
    const subscriptions = await stripe.subscriptions.list({customer:customerId,status:"all",limit:100});
    const existing = subscriptions.data.find(s => s.items.data.some(item => item.price.id === price.id) &&
      !["canceled","incomplete_expired"].includes(s.status));
    if (existing) {
      // Repair a payment/update billing rather than creating a second subscription.
      const portal = await stripe.billingPortal.sessions.create({customer:customerId,return_url:`${origin}/account`});
      res.json({url:portal.url}); return;
    }
    const open = await stripe.checkout.sessions.list({customer:customerId,status:"open",limit:100});
    const memberSessions = open.data.filter(s => s.metadata?.collectorProfileId === profile.id);
    // Existing sessions may have offered BNPL before this policy. Retire only
    // this member's open sessions; never touch a completed checkout.
    for (const candidate of memberSessions) {
      if (candidate.metadata?.paymentMethodPolicy !== MEMBERSHIP_PAYMENT_METHOD_POLICY) {
        await stripe.checkout.sessions.expire(candidate.id);
      }
    }
    const session = memberSessions.find(s => s.metadata?.paymentMethodPolicy === MEMBERSHIP_PAYMENT_METHOD_POLICY) ??
      await stripe.checkout.sessions.create({
        ...MEMBERSHIP_CHECKOUT_OPTIONS,
        customer:customerId, mode:"subscription",line_items:[{price:price.id,quantity:1}],
        client_reference_id:profile.id,metadata:{collectorProfileId:profile.id,paymentMethodPolicy:MEMBERSHIP_PAYMENT_METHOD_POLICY},
        subscription_data:{metadata:{collectorProfileId:profile.id}},
        success_url:`${origin}/?membership=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url:`${origin}/?membership=canceled`,
      },{idempotencyKey:`collector-checkout-wallets:${profile.id}:${Math.floor(Date.now()/60000)}`});
    res.json({url:session.url});
  } catch (error) {
    await client.query("ROLLBACK");
    req.log?.error({err:error},"Membership Checkout failed");
    res.status(502).json({error:"Could not open secure checkout. Please try again."});
  } finally {
    await client.query("SELECT pg_advisory_unlock(hashtextextended($1,0))",[`checkout:${profile.id}`]);
    client.release();
  }
});

router.post("/membership/verify", async (req,res) => {
  const profile = await billingMember(req,res);
  if (!profile) return;
  if (!stripeReady()) { res.status(503).json({error:"Subscriptions opening shortly."}); return; }
  const sessionId = req.body?.sessionId;
  if (typeof sessionId !== "string" || !/^cs_[A-Za-z0-9_]+$/.test(sessionId) || sessionId.length > 255) {
    res.status(400).json({error:"Invalid checkout session."}); return;
  }
  const stripe = getStripeClient();
  const session = await stripe.checkout.sessions.retrieve(sessionId);
  const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id;
  if (session.client_reference_id !== profile.id || customerId !== profile.stripeCustomerId ||
      session.metadata?.collectorProfileId !== profile.id || session.mode !== "subscription") {
    res.status(403).json({error:"This checkout does not belong to your account."}); return;
  }
  if (session.status !== "complete" || !["paid","no_payment_required"].includes(session.payment_status) || !session.subscription) {
    res.status(409).json({error:"Payment is not complete. Your collection is safe; try checking again shortly."}); return;
  }
  const subId = typeof session.subscription === "string" ? session.subscription : session.subscription.id;
  // Fetch authoritative Stripe state, never trust the browser's success flag.
  await getStripeSync().syncSingleEntity(subId);
  res.json(await getMembership(profile.id));
});

router.post("/membership/portal", async (req,res) => {
  const profile = await billingMember(req,res);
  if (!profile) return;
  if (!stripeReady()) { res.status(503).json({error:"Subscriptions opening shortly."}); return; }
  if (!profile.stripeCustomerId) { res.status(409).json({error:"No billing account exists yet."}); return; }
  const portal = await getStripeClient().billingPortal.sessions.create({
    customer:profile.stripeCustomerId,return_url:`${appOrigin(req)}/account`,
  });
  res.json({url:portal.url});
});

export default router;

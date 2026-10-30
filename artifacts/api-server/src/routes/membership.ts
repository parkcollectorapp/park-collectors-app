import { Router, type Request, type Response } from "express";
import { bucketsTable, collectorProfilesTable, db, pool } from "@workspace/db";
import { eq } from "drizzle-orm";
import { currentUserId } from "../lib/collectorAccess";
import { getMembership } from "../lib/membershipAccess";
import { FREE_YEAR_LIMIT, freeYearSpotsLeft } from "../lib/membershipPolicy";
import { getStripeClient, getStripeSync, membershipPlanReady, stripeReady } from "../stripeClient";
import { MEMBERSHIP_CHECKOUT_OPTIONS, MEMBERSHIP_PAYMENT_METHOD_POLICY } from "../lib/checkoutPaymentMethods";
import { loadCatalogDesigns } from "../lib/catalogDesignStore";
import { deliverReferralCredits } from "../lib/referrals";
import { MEMBERSHIP_CHECKOUT_POLICY, membershipPriceId, parseMembershipPlan, validMembershipPrice } from "../lib/membershipPlans";
import { recordPaidMembershipCheckout } from "../lib/membershipPurchases";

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
    freeYearSpotsLeft:freeYearSpotsLeft(row.last),monthlyPrice:"$4.99",checkoutAvailable:stripeReady(),
    catalogCount:groupCatalogRecords(catalogRows).length,
    plans:{
      monthly:{available:membershipPlanReady("monthly"),price:"$4.99/month",trialDays:10},
      annual:{available:membershipPlanReady("annual"),price:"$49.99",term:"12 months"},
      threeYear:{available:membershipPlanReady("three_year"),price:"$126.00",term:"36 months"},
    }});
});

router.get("/membership/me", async (req,res) => {
  const profile = await billingMember(req,res);
  if (!profile) return;
  res.json(await getMembership(profile.id));
});

router.post("/membership/checkout", async (req,res) => {
  const profile = await billingMember(req,res);
  if (!profile) return;
  const plan = parseMembershipPlan(req.body?.plan ?? "monthly");
  if (!plan) { res.status(400).json({error:"Choose a valid membership plan."}); return; }
  if (!membershipPlanReady(plan)) { res.status(503).json({error:"This membership plan is opening shortly."}); return; }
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
    if (plan === "monthly") {
      // Referral credits apply to subscription invoices, not upfront payments.
      await deliverReferralCredits(client,stripe,profile.id);
    }
    const priceId = membershipPriceId(plan);
    if (!priceId) { res.status(503).json({error:"This membership plan is opening shortly."}); return; }
    const price = await stripe.prices.retrieve(priceId);
    if (!validMembershipPrice(plan, price)) {
      res.status(503).json({error:"This membership plan is not configured correctly yet."}); return;
    }
    let trialDays = 0;
    if (plan === "monthly") {
      const subscriptions = await stripe.subscriptions.list({customer:customerId,status:"all",limit:100});
      const existing = subscriptions.data.find(s => s.items.data.some(item => item.price.id === price.id) &&
        !["canceled","incomplete_expired"].includes(s.status));
      if (existing) {
        // Repair a payment/update billing rather than creating a second subscription.
        const portal = await stripe.billingPortal.sessions.create({customer:customerId,return_url:`${origin}/account`});
        res.json({url:portal.url}); return;
      }
      // A member gets the trial once. A canceled trial cannot be restarted,
      // but the member can still start a paid subscription.
      trialDays = subscriptions.data.some(s =>
        s.items.data.some(item => item.price.id === price.id) && s.trial_start !== null
      ) ? 0 : 10;
    }
    const open = await stripe.checkout.sessions.list({customer:customerId,status:"open",limit:100});
    const memberSessions = open.data.filter(s => s.metadata?.collectorProfileId === profile.id);
    // Retire only this member's open sessions for a different plan or policy.
    for (const candidate of memberSessions) {
      if (candidate.metadata?.membershipPlan !== plan ||
          candidate.metadata?.membershipCheckoutPolicy !== MEMBERSHIP_CHECKOUT_POLICY ||
          candidate.metadata?.paymentMethodPolicy !== MEMBERSHIP_PAYMENT_METHOD_POLICY) {
        await stripe.checkout.sessions.expire(candidate.id);
      }
    }
    const session = memberSessions.find(s => s.metadata?.membershipPlan === plan &&
      s.metadata?.membershipCheckoutPolicy === MEMBERSHIP_CHECKOUT_POLICY &&
      s.metadata?.paymentMethodPolicy === MEMBERSHIP_PAYMENT_METHOD_POLICY) ??
      await stripe.checkout.sessions.create({
        ...MEMBERSHIP_CHECKOUT_OPTIONS,
        customer:customerId,
        mode:plan === "monthly" ? "subscription" : "payment",
        line_items:[{price:price.id,quantity:1}],
        ...(plan === "monthly" ? {
          payment_method_collection:"always" as const,
          subscription_data:{
            ...(trialDays ? {trial_period_days:trialDays} : {}),
            metadata:{collectorProfileId:profile.id,membershipPlan:plan},
          },
        } : {
          payment_intent_data:{metadata:{collectorProfileId:profile.id,membershipPlan:plan}},
        }),
        client_reference_id:profile.id,
        metadata:{
          collectorProfileId:profile.id,membershipPlan:plan,
          membershipCheckoutPolicy:MEMBERSHIP_CHECKOUT_POLICY,
          paymentMethodPolicy:MEMBERSHIP_PAYMENT_METHOD_POLICY,
        },
        success_url:`${origin}/?membership=success&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url:`${origin}/?membership=canceled`,
      },{idempotencyKey:`collector-checkout:${profile.id}:${plan}:${Math.floor(Date.now()/60000)}`});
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
  const plan = parseMembershipPlan(session.metadata?.membershipPlan);
  if (session.client_reference_id !== profile.id || customerId !== profile.stripeCustomerId ||
      session.metadata?.collectorProfileId !== profile.id || !plan) {
    res.status(403).json({error:"This checkout does not belong to your account."}); return;
  }
  if (plan !== "monthly") {
    if (session.mode !== "payment" || session.status !== "complete" || session.payment_status !== "paid") {
      res.status(409).json({error:"Payment is not complete. Your collection is safe; try checking again shortly."}); return;
    }
    await recordPaidMembershipCheckout(sessionId, profile.id);
    res.json(await getMembership(profile.id)); return;
  }
  if (session.mode !== "subscription" || session.status !== "complete" ||
      !["paid","no_payment_required"].includes(session.payment_status) || !session.subscription) {
    res.status(409).json({error:"Your trial or payment is not confirmed yet. Your collection is safe; check again shortly."}); return;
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

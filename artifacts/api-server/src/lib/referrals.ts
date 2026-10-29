import { createHash, randomBytes } from "node:crypto";
import type Stripe from "stripe";
import { pool, type PoolClient } from "@workspace/db";
import { getStripeClient, stripeReady } from "../stripeClient";
import { logger } from "./logger";

export const REFERRAL_CREDIT_CENTS = 499;
type Sql = Pick<PoolClient, "query">;
export class InvalidReferral extends Error {}
export function referralEmailHash(email: string) {
  let [local, domain] = email.trim().toLowerCase().split("@");
  if (domain === "googlemail.com") domain = "gmail.com";
  if (domain === "gmail.com") local = local.split("+")[0].replaceAll(".", "");
  return createHash("sha256").update(`${local}@${domain}`).digest("hex");
}

/** Inside the SAME transaction as a brand-new completed collector profile. */
export async function recordReferral(sql: Sql, id: string, email: string, code?: string) {
  if (!code?.trim()) return;
  const row = /^[a-f0-9]{24}$/.test(code.trim()) ? (await sql.query(
    `SELECT p.id,p.email FROM referral_codes c JOIN collector_profiles p ON p.id=c.member_id
     WHERE c.code=$1 AND p.member_type='Collector' AND p.group_confirmed=true`, [code.trim()])).rows[0] : null;
  const hash = referralEmailHash(email);
  if (!row || row.id === id || referralEmailHash(row.email) === hash) {
    throw new InvalidReferral("That referral code is invalid or belongs to you. Please remove or correct it.");
  }
  // The unique email fingerprint prevents deleting/recreating an identity to earn again.
  await sql.query(`INSERT INTO member_referrals(referred_id,referrer_id,email_hash)
    VALUES($1,$2,$3) ON CONFLICT DO NOTHING`, [id,row.id,hash]);
}

function priceId(line: any) {
  const price = line.pricing?.price_details?.price ?? line.price;
  return typeof price === "string" ? price : price?.id;
}
export function qualifyingInvoice(invoice: Stripe.Invoice, configuredPrice: string) {
  return invoice.status === "paid" && invoice.currency === "usd" && invoice.amount_paid > 0
    && !(invoice as any).paid_out_of_band
    && ["subscription_create","subscription_cycle"].includes(invoice.billing_reason ?? "")
    && invoice.lines.data.some(line => priceId(line) === configuredPrice && (line.quantity ?? 1) === 1);
}

/** Always retrieve the invoice from Stripe, even for signature-verified webhook events. */
export async function qualifyReferral(sql: Sql, stripe: Stripe, invoiceId: string, configuredPrice: string) {
  const invoice = await stripe.invoices.retrieve(invoiceId);
  if (!qualifyingInvoice(invoice, configuredPrice)) return false;
  const customer = typeof invoice.customer === "string" ? invoice.customer : invoice.customer?.id;
  if (!customer) return false;
  const profiles = (await sql.query("SELECT id FROM collector_profiles WHERE stripe_customer_id=$1", [customer])).rows;
  if (profiles.length !== 1) return false;
  const result = await sql.query(`UPDATE member_referrals SET invoice_id=$2,qualified_at=statement_timestamp(),
      retry_at=NULL,credit_error=NULL WHERE referred_id=$1 AND invoice_id IS NULL
      AND date_trunc('second',created_at) <= to_timestamp($3) RETURNING referred_id`,
    [profiles[0].id,invoice.id,invoice.created]);
  return !!result.rowCount;
}

/** Ledger locking + Stripe idempotency + remote-history recovery survive lost responses. */
export async function deliverReferralCredits(sql: Sql, stripe: Stripe, referrerId: string) {
  await sql.query("BEGIN");
  try {
    const rows = (await sql.query(`SELECT r.* FROM member_referrals r
      WHERE r.referrer_id=$1 AND r.qualified_at IS NOT NULL AND r.credit_id IS NULL
      ORDER BY r.created_at,r.referred_id LIMIT 25 FOR UPDATE`, [referrerId])).rows;
    const profile = (await sql.query("SELECT stripe_customer_id FROM collector_profiles WHERE id=$1", [referrerId])).rows[0];
    if (!profile?.stripe_customer_id || !rows.length) { await sql.query("COMMIT"); return; }
    const customer = profile.stripe_customer_id as string;
    // Paginate the immutable ledger: unlike idempotency keys this survives >24-hour retries.
    const history: Stripe.CustomerBalanceTransaction[] = [];
    for await (const transaction of stripe.customers.listBalanceTransactions(customer, {limit:100})) history.push(transaction);
    for (const row of rows) {
      const existing = history.find(t => t.metadata?.collectorReferral === row.referred_id);
      if (existing && (existing.amount !== -REFERRAL_CREDIT_CENTS || existing.currency !== "usd")) {
        throw new Error("Referral credit requires owner review.");
      }
      const credit = existing ?? await stripe.customers.createBalanceTransaction(customer, {
        amount: -REFERRAL_CREDIT_CENTS, currency: "usd",
        description: "One free membership month — collector referral",
        metadata: { collectorReferral: row.referred_id },
      }, { idempotencyKey: `collector-referral-v1:${row.referred_id}` });
      await sql.query(`UPDATE member_referrals SET credit_id=$2,credited_at=statement_timestamp(),
        retry_at=NULL,credit_error=NULL WHERE referred_id=$1`, [row.referred_id,credit.id]);
    }
    await sql.query("COMMIT");
  } catch (error) {
    await sql.query("ROLLBACK");
    throw error;
  }
}

export async function referralDashboard(sql: Sql, id: string) {
  const profile = (await sql.query("SELECT member_type,group_confirmed,stripe_customer_id FROM collector_profiles WHERE id=$1", [id])).rows[0];
  if (!profile?.group_confirmed) return null;
  const eligible = profile.member_type === "Collector";
  if (eligible) await sql.query("INSERT INTO referral_codes(member_id,code) VALUES($1,$2) ON CONFLICT(member_id) DO NOTHING", [id,randomBytes(12).toString("hex")]);
  const { rows:[counts] } = await sql.query(`SELECT count(*)::int AS total,
    count(qualified_at)::int AS earned,count(credit_id)::int AS credited,
    bool_or(credit_error IS NOT NULL) AS error FROM member_referrals WHERE referrer_id=$1`, [id]);
  const code = eligible ? (await sql.query("SELECT code FROM referral_codes WHERE member_id=$1",[id])).rows[0].code : null;
  let billingCreditCents: number | null = null;
  if (profile.stripe_customer_id && stripeReady()) {
    try {
      const customer = await getStripeClient().customers.retrieve(profile.stripe_customer_id);
      if (!customer.deleted) billingCreditCents = Math.max(0,-customer.balance);
    } catch { /* Do not fabricate a balance if Stripe is temporarily unavailable. */ }
  }
  return { eligible,code,totalReferrals:counts.total,earnedMonths:counts.earned,
    creditedMonths:counts.credited,pendingCreditMonths:counts.earned-counts.credited,
    billingCreditCents,syncError:!!counts.error };
}

let running = false;
export async function runReferralRewards() {
  if (running || !stripeReady()) return;
  running = true;
  let client: PoolClient | undefined;
  try {
    client = await pool.connect();
    const stripe = getStripeClient();
    const rows = (await client.query(`SELECT r.referred_id,r.referrer_id,r.qualified_at,p.stripe_customer_id
      FROM member_referrals r LEFT JOIN collector_profiles p ON p.id=r.referred_id
      WHERE r.credit_id IS NULL AND (r.retry_at IS NULL OR r.retry_at<=now())
        AND (r.qualified_at IS NOT NULL OR p.id IS NOT NULL)
        AND EXISTS(SELECT 1 FROM collector_profiles owner WHERE owner.id=r.referrer_id)
      ORDER BY COALESCE(r.retry_at,r.created_at),r.referred_id LIMIT 50`)).rows;
    for (const row of rows) {
      try {
        if (!row.qualified_at && row.stripe_customer_id) {
          const invoices: Stripe.Invoice[] = [];
          for await (const invoice of stripe.invoices.list({customer:row.stripe_customer_id,status:"paid",limit:100})) {
            if (qualifyingInvoice(invoice,process.env.STRIPE_PRICE_ID!)) invoices.push(invoice);
          }
          for (const invoice of invoices.sort((a,b) => a.created-b.created)) {
            if (await qualifyReferral(client,stripe,invoice.id,process.env.STRIPE_PRICE_ID!)) break;
          }
        }
        await deliverReferralCredits(client,stripe,row.referrer_id);
        await client.query("UPDATE member_referrals SET retry_at=now()+interval '15 minutes' WHERE referred_id=$1 AND credit_id IS NULL", [row.referred_id]);
      } catch {
        await client.query(`UPDATE member_referrals SET credit_error='Billing sync is waiting for a retry or owner review.',
          retry_at=now()+interval '15 minutes' WHERE referred_id=$1`, [row.referred_id]);
        logger.warn("Referral reward sync will retry; no successful credit is assumed.");
      }
    }
  } finally { client?.release(); running = false; }
}

export async function processReferralEvent(event: Stripe.Event) {
  let invoice: string | Stripe.Invoice | null = null;
  if (event.type === "invoice.paid" || event.type === "invoice.payment_succeeded") invoice = event.data.object.id;
  else if (event.type === "checkout.session.completed" && event.data.object.mode === "subscription") invoice = event.data.object.invoice;
  else if (event.type === "customer.subscription.created" || event.type === "customer.subscription.updated") invoice = event.data.object.latest_invoice;
  const invoiceId = typeof invoice === "string" ? invoice : invoice?.id;
  if (!invoiceId) return;
  const client = await pool.connect();
  try {
    await qualifyReferral(client,getStripeClient(),invoiceId,process.env.STRIPE_PRICE_ID!);
  } finally { client.release(); }
  void runReferralRewards().catch(() => logger.warn("Referral reward delivery will retry."));
}

export function startReferralWorker() {
  const run = () => { void runReferralRewards().catch(() => logger.warn("Referral rewards could not be checked; will retry.")); };
  setInterval(run, 5*60_000).unref();
  run();
}

import { ReplitConnectors } from "@replit/connectors-sdk";
import { pool, type PoolClient } from "@workspace/db";
import { appEmailSender } from "./emailSender";
import { logger } from "./logger";

export const OWNER_REPORT_TIMEZONE = "America/New_York";
export type OwnerDailyReportType = "signups" | "sales";
type SqlClient = Pick<PoolClient, "query">;
type DailyReportMetrics = {
  signupCount: number;
  paidOrderCount: number;
  buyerGrossCents: number;
  refundedOrderCount: number;
  refundedGrossCents: number;
  releasedOrderCount: number;
  platformFeesReleasedCents: number;
};
type EmailMessage = { subject: string; text: string };
type Sender = (to: string, message: EmailMessage, key: string) => Promise<void>;
const connectors = new ReplitConnectors();
const REPORT_TYPES: OwnerDailyReportType[] = ["signups", "sales"];

function easternParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: OWNER_REPORT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const value = (type: string) => parts.find(part => part.type === type)!.value;
  return { year: Number(value("year")), month: Number(value("month")), day: Number(value("day")) };
}

export function easternDay(date = new Date()) {
  const { year, month, day } = easternParts(date);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function utcAtEasternMidnight(day: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) throw new Error("Report day must use YYYY-MM-DD.");
  const target = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  let guess = target;
  const format = new Intl.DateTimeFormat("en-US", {
    timeZone: OWNER_REPORT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  for (let attempt = 0; attempt < 4; attempt++) {
    const parts = format.formatToParts(new Date(guess));
    const value = (type: string) => Number(parts.find(part => part.type === type)!.value);
    const rendered = Date.UTC(value("year"), value("month") - 1, value("day"),
      value("hour"), value("minute"), value("second"));
    const delta = target - rendered;
    guess += delta;
    if (!delta) break;
  }
  return new Date(guess);
}

export function easternDayRange(day: string) {
  const start = utcAtEasternMidnight(day);
  const nextDate = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(nextDate.getTime())) throw new Error("Report day is invalid.");
  nextDate.setUTCDate(nextDate.getUTCDate() + 1);
  const nextDay = nextDate.toISOString().slice(0, 10);
  return { start, end: utcAtEasternMidnight(nextDay) };
}

export function previousEasternDay(date = new Date()) {
  const current = easternDay(date);
  const previous = new Date(`${current}T00:00:00Z`);
  previous.setUTCDate(previous.getUTCDate() - 1);
  return previous.toISOString().slice(0, 10);
}

export function dailySignupEmail(day: string, signupCount: number): EmailMessage {
  return {
    subject: `Daily new-member report — ${day}`,
    text: [
      `New members on ${day} (Eastern time): ${signupCount}`,
      "",
      "This counts completed collector profiles by their signup date.",
    ].join("\n"),
  };
}

export function dailySalesEmail(day: string, metrics: DailyReportMetrics): EmailMessage {
  const money = (cents: number) => new Intl.NumberFormat("en-US", {
    style: "currency", currency: "USD",
  }).format(cents / 100);
  return {
    subject: `Daily marketplace sales report — ${day}`,
    text: [
      `Marketplace sales on ${day} (Eastern time):`,
      `Paid orders: ${metrics.paidOrderCount}`,
      `Buyer total: ${money(metrics.buyerGrossCents)} (items and shipping)`,
      `Full refunds issued: ${metrics.refundedOrderCount} orders, ${money(metrics.refundedGrossCents)}`,
      "",
      `App fees released: ${money(metrics.platformFeesReleasedCents)} across ${metrics.releasedOrderCount} orders`,
      "App fees are counted only after the seller payout is released. Buyer totals include money owed to sellers and are not app earnings.",
    ].join("\n"),
  };
}

async function ensureDeliveryTable(client: SqlClient) {
  await client.query(`CREATE TABLE IF NOT EXISTS owner_daily_report_deliveries (
    report_day date NOT NULL,
    report_type text NOT NULL CHECK (report_type IN ('signups','sales')),
    status text NOT NULL CHECK (status IN ('pending','sending','sent','failed')),
    started_at timestamptz NOT NULL DEFAULT now(),
    sent_at timestamptz,
    attempts integer NOT NULL DEFAULT 0,
    last_error text,
    PRIMARY KEY (report_day, report_type)
  )`);
}

async function loadMetrics(client: SqlClient, start: Date, end: Date): Promise<DailyReportMetrics> {
  const [signups, sales, refunds, released] = await Promise.all([
    client.query<{ count: string | number }>(`
      SELECT count(*)::int AS count FROM collector_profiles
      WHERE joined_at >= $1 AND joined_at < $2`, [start, end]),
    client.query<{
      count: string | number; gross: string | number;
    }>(`
      SELECT count(*)::int AS count, COALESCE(sum(gross_cents),0)::bigint AS gross
      FROM marketplace_orders WHERE paid_at >= $1 AND paid_at < $2`, [start, end]),
    client.query<{ count: string | number; gross: string | number }>(`
      SELECT count(*)::int AS count, COALESCE(sum(gross_cents),0)::bigint AS gross
      FROM marketplace_orders WHERE refund_id IS NOT NULL AND refunded_at >= $1 AND refunded_at < $2`,
    [start, end]),
    client.query<{ count: string | number; fees: string | number }>(`
      SELECT count(*)::int AS count,
        COALESCE(sum(COALESCE(platform_fee_cents,fee_cents)),0)::bigint AS fees
      FROM marketplace_orders WHERE transfer_id IS NOT NULL AND released_at >= $1 AND released_at < $2`,
    [start, end]),
  ]);
  const number = (value: string | number | undefined) => Number(value ?? 0);
  return {
    signupCount: number(signups.rows[0]?.count),
    paidOrderCount: number(sales.rows[0]?.count),
    buyerGrossCents: number(sales.rows[0]?.gross),
    refundedOrderCount: number(refunds.rows[0]?.count),
    refundedGrossCents: number(refunds.rows[0]?.gross),
    releasedOrderCount: number(released.rows[0]?.count),
    platformFeesReleasedCents: number(released.rows[0]?.fees),
  };
}

async function sendOwnerEmail(to: string, message: EmailMessage, key: string) {
  const from = appEmailSender();
  if (!from) throw new Error("The app email sender is not configured.");
  const response = await connectors.proxy("resend", "/emails", {
    method: "POST",
    headers: { "Idempotency-Key": key },
    body: { from, to, ...message },
  });
  if (!response.ok) throw new Error(`Resend rejected the owner report (HTTP ${response.status}).`);
  const body = await response.json() as { id?: string };
  if (!body.id) throw new Error("Resend did not confirm the owner report email.");
}

async function queueDay(client: SqlClient, day: string) {
  await client.query(`INSERT INTO owner_daily_report_deliveries(report_day,report_type,status)
    VALUES($1,'signups','pending'),($1,'sales','pending')
    ON CONFLICT(report_day,report_type) DO NOTHING`, [day]);
}

async function outstandingDays(client: SqlClient, throughDay: string) {
  const { rows } = await client.query<{ day: string }>(`
    SELECT DISTINCT report_day::text AS day FROM owner_daily_report_deliveries
    WHERE report_day <= $1 AND (
      status IN ('pending','failed') OR
      (status='sending' AND started_at < now()-interval '15 minutes')
    )
    ORDER BY day ASC LIMIT 31`, [throughDay]);
  return rows.map(row => row.day);
}

async function claimReport(client: SqlClient, day: string, type: OwnerDailyReportType) {
  const { rows } = await client.query<{ status: string }>(`
    INSERT INTO owner_daily_report_deliveries(report_day,report_type,status)
    VALUES($1,$2,'pending')
    ON CONFLICT(report_day,report_type) DO UPDATE SET
      status='sending',started_at=now(),attempts=owner_daily_report_deliveries.attempts+1,last_error=NULL
    WHERE owner_daily_report_deliveries.status IN ('pending','failed')
       OR (owner_daily_report_deliveries.status='sending'
           AND owner_daily_report_deliveries.started_at < now()-interval '15 minutes')
    RETURNING status`, [day, type]);
  return rows.length > 0;
}

async function markSent(client: SqlClient, day: string, type: OwnerDailyReportType) {
  await client.query(`UPDATE owner_daily_report_deliveries
    SET status='sent',sent_at=now(),last_error=NULL
    WHERE report_day=$1 AND report_type=$2`, [day, type]);
}

async function markFailed(client: SqlClient, day: string, type: OwnerDailyReportType) {
  await client.query(`UPDATE owner_daily_report_deliveries
    SET status='failed',last_error='Email delivery failed; retry on the next scheduled run.'
    WHERE report_day=$1 AND report_type=$2`, [day, type]);
}

export async function runOwnerDailyReports(options: {
  date?: Date;
  client?: SqlClient;
  send?: Sender;
} = {}) {
  const client = options.client ?? pool;
  const day = previousEasternDay(options.date);
  const recipient = process.env.POPCORN_ADMIN_EMAIL?.trim();
  if (!recipient || !process.env.POPCORN_RELEASES_FROM?.trim()) {
    throw new Error("Owner report recipient and sender settings must be configured.");
  }
  await ensureDeliveryTable(client);
  await queueDay(client, day);
  const days = await outstandingDays(client, day);
  if (!days.includes(day)) days.push(day);
  const errors: string[] = [];
  const mostRecentResults: Record<OwnerDailyReportType, "sent" | "already_sent" | "in_progress"> = {
    signups: "in_progress",
    sales: "in_progress",
  };
  const send = options.send ?? sendOwnerEmail;
  for (const reportDay of days) {
    const { start: reportStart, end: reportEnd } = easternDayRange(reportDay);
    const metrics = await loadMetrics(client, reportStart, reportEnd);
    const messages: Record<OwnerDailyReportType, EmailMessage> = {
      signups: dailySignupEmail(reportDay, metrics.signupCount),
      sales: dailySalesEmail(reportDay, metrics),
    };
    for (const type of REPORT_TYPES) {
      const claimed = await claimReport(client, reportDay, type);
      if (!claimed) {
        const { rows } = await client.query<{ status: string }>(`
          SELECT status FROM owner_daily_report_deliveries WHERE report_day=$1 AND report_type=$2`,
        [reportDay, type]);
        if (reportDay === day) {
          mostRecentResults[type] = rows[0]?.status === "sent" ? "already_sent" : "in_progress";
        }
        continue;
      }
      try {
        await send(recipient, messages[type], `owner-daily-${type}-${reportDay}`);
        await markSent(client, reportDay, type);
        if (reportDay === day) mostRecentResults[type] = "sent";
      } catch (error) {
        await markFailed(client, reportDay, type);
        logger.warn({ reportType: type, day: reportDay, err: error }, "Owner daily report email failed");
        errors.push(`${reportDay} ${type}`);
      }
    }
  }
  if (errors.length) throw new Error("One or more daily reports could not be sent; the scheduled job will retry them.");
  return {
    day, timezone: OWNER_REPORT_TIMEZONE, reports: mostRecentResults,
    retriedDays: days.filter(reportDay => reportDay < day),
  };
}

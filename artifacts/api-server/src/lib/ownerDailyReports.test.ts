import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dailySalesEmail,
  dailySignupEmail,
  easternDay,
  easternDayRange,
  previousEasternDay,
  runOwnerDailyReports,
} from "./ownerDailyReports";

test("uses the previous Eastern calendar day and handles DST day lengths", () => {
  assert.equal(easternDay(new Date("2026-12-12T04:30:00Z")), "2026-12-11");
  assert.equal(previousEasternDay(new Date("2026-12-12T13:00:00Z")), "2026-12-11");
  const spring = easternDayRange("2026-03-08");
  const fall = easternDayRange("2026-11-01");
  assert.equal(spring.start.toISOString(), "2026-03-08T05:00:00.000Z");
  assert.equal((spring.end.getTime() - spring.start.getTime()) / 3_600_000, 23);
  assert.equal(fall.start.toISOString(), "2026-11-01T04:00:00.000Z");
  assert.equal((fall.end.getTime() - fall.start.getTime()) / 3_600_000, 25);
});

test("email copy distinguishes buyer totals from released app fees", () => {
  assert.match(dailySignupEmail("2026-12-11", 4).text, /completed collector profiles/);
  const email = dailySalesEmail("2026-12-11", {
    signupCount: 4,
    paidOrderCount: 2,
    buyerGrossCents: 9200,
    refundedOrderCount: 1,
    refundedGrossCents: 4600,
    releasedOrderCount: 1,
    platformFeesReleasedCents: 500,
  });
  assert.match(email.text, /Buyer total: \$92\.00/);
  assert.match(email.text, /Full refunds issued: 1 orders, \$46\.00/);
  assert.match(email.text, /App fees released: \$5\.00 across 1 orders/);
  assert.match(email.text, /not app earnings/);
});

test("sends each report once and retries only the report that failed", async () => {
  const originalRecipient = process.env.POPCORN_ADMIN_EMAIL;
  const originalSender = process.env.POPCORN_RELEASES_FROM;
  process.env.POPCORN_ADMIN_EMAIL = "owner@example.invalid";
  process.env.POPCORN_RELEASES_FROM = "reports@example.invalid";
  const deliveries = new Map<string, { status: string; attempts: number }>();
  const sent: string[] = [];
  let failSalesOnce = true;
  const client = {
    async query(sql: string, values: unknown[] = []) {
      if (sql.includes("CREATE TABLE IF NOT EXISTS")) return { rows: [] };
      if (sql.includes("VALUES($1,'signups','pending')")) {
        for (const type of ["signups", "sales"]) {
          const key = `${values[0]}:${type}`;
          if (!deliveries.has(key)) deliveries.set(key, { status: "pending", attempts: 0 });
        }
        return { rows: [] };
      }
      if (sql.includes("SELECT DISTINCT report_day::text")) {
        const throughDay = String(values[0]);
        const days = [...deliveries.entries()]
          .filter(([key, value]) => key.split(":")[0] <= throughDay && ["pending", "failed"].includes(value.status))
          .map(([key]) => key.split(":")[0]);
        return { rows: [...new Set(days)].sort().map(day => ({ day })) };
      }
      if (sql.includes("FROM collector_profiles")) return { rows: [{ count: 3 }] };
      if (sql.includes("FROM marketplace_orders") && sql.includes("paid_at >=")) {
        return { rows: [{ count: 2, gross: 9200 }] };
      }
      if (sql.includes("FROM marketplace_orders") && sql.includes("refund_id IS NOT NULL")) {
        return { rows: [{ count: 1, gross: 4600 }] };
      }
      if (sql.includes("FROM marketplace_orders") && sql.includes("transfer_id IS NOT NULL")) {
        return { rows: [{ count: 1, fees: 500 }] };
      }
      if (sql.includes("INSERT INTO owner_daily_report_deliveries")) {
        const key = `${values[0]}:${values[1]}`;
        const current = deliveries.get(key);
        if (current?.status === "sent" || current?.status === "sending") return { rows: [] };
        deliveries.set(key, { status: "sending", attempts: (current?.attempts ?? 0) + 1 });
        return { rows: [{ status: "sending" }] };
      }
      if (sql.includes("SELECT status FROM owner_daily_report_deliveries")) {
        const current = deliveries.get(`${values[0]}:${values[1]}`);
        return { rows: current ? [{ status: current.status }] : [] };
      }
      if (sql.includes("SET status='sent'")) {
        deliveries.set(`${values[0]}:${values[1]}`, {
          ...deliveries.get(`${values[0]}:${values[1]}`)!, status: "sent",
        });
        return { rows: [] };
      }
      if (sql.includes("SET status='failed'")) {
        deliveries.set(`${values[0]}:${values[1]}`, {
          ...deliveries.get(`${values[0]}:${values[1]}`)!, status: "failed",
        });
        return { rows: [] };
      }
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
  };
  try {
    await assert.rejects(runOwnerDailyReports({
      date: new Date("2026-12-12T13:00:00Z"),
      client: client as never,
      send: async (_to, message, key) => {
        sent.push(key);
        if (key.includes("-sales-") && failSalesOnce) {
          failSalesOnce = false;
          assert.match(message.subject, /marketplace sales/i);
          throw new Error("simulated email failure");
        }
      },
    }), /daily reports could not be sent/);
    assert.deepEqual(sent, ["owner-daily-signups-2026-12-11", "owner-daily-sales-2026-12-11"]);
    const completed = await runOwnerDailyReports({
      date: new Date("2026-12-13T13:00:00Z"),
      client: client as never,
      send: async (_to, _message, key) => { sent.push(key); },
    });
    assert.deepEqual(completed.reports, { signups: "sent", sales: "sent" });
    assert.deepEqual(completed.retriedDays, ["2026-12-11"]);
    assert.equal(sent.filter(key => key.includes("-signups-")).length, 2);
    assert.equal(sent.filter(key => key.includes("-sales-")).length, 3);
  } finally {
    if (originalRecipient === undefined) delete process.env.POPCORN_ADMIN_EMAIL;
    else process.env.POPCORN_ADMIN_EMAIL = originalRecipient;
    if (originalSender === undefined) delete process.env.POPCORN_RELEASES_FROM;
    else process.env.POPCORN_RELEASES_FROM = originalSender;
  }
});

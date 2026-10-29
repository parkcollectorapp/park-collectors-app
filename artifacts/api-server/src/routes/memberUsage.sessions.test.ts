import assert from "node:assert/strict";
import { once } from "node:events";
import { after, mock, test } from "node:test";
import express from "express";
import { weekStartUtc } from "../lib/memberUsage";

const profiles = new Set(["member-1"]);
const sessions = new Map<string, { member_id: string; last_heartbeat: Date; is_active: boolean }>();
const weeks = new Map<string, { member_id: string; week_start: string; sign_ins: number; active_seconds: number }>();
const visits: Array<{ member_id: string; week_start: string; feature: string }> = [];

function weekKey(memberId: string, weekStart: string) { return `${memberId}:${weekStart}`; }

mock.module("@workspace/db", { namedExports: {
  pool: {
    query: async (query: string, params: unknown[] = []) => {
      if (query.startsWith("DELETE FROM member_activity_") || query.startsWith("DELETE FROM member_feature_visits")) {
        return { rows: [], rowCount: 0 };
      }
      if (query.includes("SELECT id FROM collector_profiles")) {
        const rows = profiles.has(String(params[0])) ? [{ id: params[0] }] : [];
        return { rows, rowCount: rows.length };
      }
      if (query.includes("SELECT member_id FROM member_activity_sessions")) {
        const session = sessions.get(String(params[0]));
        return { rows: session ? [{ member_id: session.member_id }] : [] };
      }
      if (query.includes("INSERT INTO member_feature_visits")) {
        visits.push({ member_id: String(params[1]), week_start: weekStartUtc(new Date()), feature: String(params[2]) });
        return { rows: [], rowCount: 1 };
      }
      if (query.includes("FROM member_activity_weeks")) {
        return { rows: [...weeks.values()] };
      }
      if (query.includes("FROM member_feature_visits")) {
        const counts = new Map<string, { member_id: string; name: string; week_start: string; feature: string; visits: number }>();
        for (const visit of visits) {
          const key = `${visit.member_id}:${visit.week_start}:${visit.feature}`;
          const item = counts.get(key) ?? { member_id: visit.member_id, name: "Sample Collector", week_start: visit.week_start, feature: visit.feature, visits: 0 };
          item.visits++;
          counts.set(key, item);
        }
        return { rows: [...counts.values()] };
      }
      throw new Error(`Unexpected query in isolated activity test: ${query}`);
    },
    connect: async () => ({
      query: async (query: string, params: unknown[] = []) => {
        if (query === "BEGIN" || query === "COMMIT" || query === "ROLLBACK") return { rows: [] };
        if (query.includes("SELECT id FROM collector_profiles")) {
          const rows = profiles.has(String(params[0])) ? [{ id: params[0] }] : [];
          return { rows, rowCount: rows.length };
        }
        if (query.includes("INSERT INTO member_activity_sessions")) {
          const hash = String(params[0]), memberId = String(params[1]);
          if (sessions.has(hash)) return { rows: [], rowCount: 0 };
          sessions.set(hash, { member_id: memberId, last_heartbeat: new Date(), is_active: true });
          return { rows: [{ member_id: memberId }], rowCount: 1 };
        }
        if (query.includes("SELECT member_id FROM member_activity_sessions")) {
          const session = sessions.get(String(params[0]));
          return { rows: session ? [{ member_id: session.member_id }] : [] };
        }
        if (query.includes("VALUES($1,date_trunc")) {
          const memberId = String(params[0]), weekStart = weekStartUtc(new Date());
          const key = weekKey(memberId, weekStart);
          const row = weeks.get(key) ?? { member_id: memberId, week_start: weekStart, sign_ins: 0, active_seconds: 0 };
          row.sign_ins++;
          weeks.set(key, row);
          return { rows: [] };
        }
        if (query.includes("SELECT member_id,last_heartbeat,is_active")) {
          const session = sessions.get(String(params[0]));
          return { rows: session ? [session] : [] };
        }
        if (query.includes("UPDATE member_activity_sessions")) {
          const session = sessions.get(String(params[0]));
          if (session) {
            session.last_heartbeat = new Date(params[1] as Date);
            session.is_active = Boolean(params[2]);
          }
          return { rows: [] };
        }
        if (query.includes("VALUES($1,$2,0,$3)")) {
          const memberId = String(params[0]), weekStart = String(params[1]), seconds = Number(params[2]);
          const key = weekKey(memberId, weekStart);
          const row = weeks.get(key) ?? { member_id: memberId, week_start: weekStart, sign_ins: 0, active_seconds: 0 };
          row.active_seconds += seconds;
          weeks.set(key, row);
          return { rows: [] };
        }
        throw new Error(`Unexpected transaction query in isolated activity test: ${query}`);
      },
      release: () => undefined,
    }),
  },
} });
mock.module("@clerk/express", { namedExports: {
  getAuth: (req: express.Request) => ({ sessionId: req.get("x-fixture-session") ?? null }),
} });
mock.module(new URL("../lib/collectorAccess.ts", import.meta.url).href, { namedExports: {
  currentUserId: (req: express.Request) => req.get("x-fixture-user") ?? null,
  getAdminEmail: async (req: express.Request) =>
    req.get("x-fixture-user") === "owner" ? "owner@example.invalid" : null,
} });
after(() => mock.restoreAll());

test("isolated member sessions count one sign-in, cap idle time, and report aggregate feature visits", async () => {
  sessions.clear();
  weeks.clear();
  visits.length = 0;
  const router = (await import("./memberUsage")).default;
  const app = express();
  app.use(express.json());
  app.use(router);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as { port: number };
  const memberHeaders = { "content-type": "application/json", "x-fixture-user": "member-1", "x-fixture-session": "isolated-session" };
  const post = (path: string, body?: unknown) => fetch(`http://127.0.0.1:${address.port}${path}`, {
    method: "POST", headers: memberHeaders, body: body === undefined ? undefined : JSON.stringify(body),
  });
  try {
    assert.equal((await post("/collectors/activity/session")).status, 200);
    assert.equal((await post("/collectors/activity/session")).status, 200);
    assert.equal([...weeks.values()][0].sign_ins, 1, "retries for one Clerk session count once");

    const [sessionHash, session] = [...sessions.entries()][0];
    session.last_heartbeat = new Date(Date.now() - 5 * 60_000);
    assert.equal((await post("/collectors/activity/heartbeat", { isActive: true })).status, 200);
    assert.equal([...weeks.values()][0].active_seconds, 90, "a long inactive gap is capped");

    session.is_active = false;
    session.last_heartbeat = new Date(Date.now() - 5 * 60_000);
    assert.equal((await post("/collectors/activity/heartbeat", { isActive: true })).status, 200);
    assert.equal([...weeks.values()][0].active_seconds, 90, "inactive time is not counted");
    session.is_active = true;
    session.last_heartbeat = new Date(Date.now() - 5 * 60_000);
    assert.equal((await post("/collectors/activity/heartbeat", { isActive: false })).status, 200);
    assert.equal([...weeks.values()][0].active_seconds, 180);

    assert.equal((await post("/collectors/activity/feature", {
      eventId: "123e4567-e89b-42d3-a456-426614174000", feature: "marketplace",
    })).status, 200);
    const report = await fetch(`http://127.0.0.1:${address.port}/collectors/admin/usage-report?weeks=4`, {
      headers: { "x-fixture-user": "owner" },
    });
    assert.equal(report.status, 200);
    const body = await report.json() as {
      members: Array<{ memberId: string; weeks: Array<{ signIns: number; activeSeconds: number; features: Array<{ feature: string; visits: number }> }> }>;
    };
    assert.equal(body.members[0].memberId, "member-1");
    assert.equal(body.members[0].weeks[0].signIns, 1);
    assert.equal(body.members[0].weeks[0].activeSeconds, 180);
    assert.deepEqual(body.members[0].weeks[0].features, [{ feature: "marketplace", visits: 1 }]);
    assert.equal(sessionHash.length, 64, "database stores only a hashed Clerk session identifier");
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
});

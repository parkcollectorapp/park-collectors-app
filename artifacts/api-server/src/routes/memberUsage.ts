import { createHash } from "node:crypto";
import { Router } from "express";
import { getAuth } from "@clerk/express";
import { pool } from "@workspace/db";
import { currentUserId, getAdminEmail } from "../lib/collectorAccess";
import { activitySeconds, isMemberUsageFeature, usageReportStart, weekStartUtc } from "../lib/memberUsage";

const router = Router();
const allowedWeeks = new Set([4, 12, 26, 52]);
let lastPrunedAt = 0;

async function pruneOldUsageData() {
  const now = Date.now();
  if (now - lastPrunedAt < 24 * 60 * 60 * 1000) return;
  await pool.query("DELETE FROM member_activity_sessions WHERE started_at < now()-interval '400 days'");
  await pool.query("DELETE FROM member_activity_weeks WHERE week_start < (now() AT TIME ZONE 'UTC')::date-400");
  await pool.query("DELETE FROM member_feature_visits WHERE visited_at < now()-interval '400 days'");
  lastPrunedAt = now;
}

function activityIdentity(req: Parameters<typeof getAuth>[0]) {
  const memberId = currentUserId(req);
  const clerkSessionId = getAuth(req).sessionId;
  if (!memberId || !clerkSessionId) return null;
  return {
    memberId,
    sessionHash: createHash("sha256").update(clerkSessionId).digest("hex"),
  };
}

router.post("/collectors/activity/session", async (req, res): Promise<void> => {
  const identity = activityIdentity(req);
  if (!identity) { res.status(401).json({ error: "Sign in to continue." }); return; }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const profile = await client.query("SELECT id FROM collector_profiles WHERE id=$1", [identity.memberId]);
    if (!profile.rowCount) {
      await client.query("ROLLBACK");
      res.status(403).json({ error: "Complete your collector profile first." });
      return;
    }
    const inserted = await client.query(`
      INSERT INTO member_activity_sessions(session_hash,member_id,started_at,last_heartbeat,is_active)
      VALUES($1,$2,now(),now(),true)
      ON CONFLICT(session_hash) DO NOTHING
      RETURNING member_id`, [identity.sessionHash, identity.memberId]);
    const existing = inserted.rows[0] ?? (await client.query<{ member_id: string }>(
      "SELECT member_id FROM member_activity_sessions WHERE session_hash=$1", [identity.sessionHash],
    )).rows[0];
    if (existing?.member_id !== identity.memberId) {
      await client.query("ROLLBACK");
      res.status(403).json({ error: "Activity session could not be verified." });
      return;
    }
    if (inserted.rowCount) {
      await client.query(`
        INSERT INTO member_activity_weeks(member_id,week_start,sign_ins,active_seconds)
        VALUES($1,date_trunc('week',now() AT TIME ZONE 'UTC')::date,1,0)
        ON CONFLICT(member_id,week_start)
        DO UPDATE SET sign_ins=member_activity_weeks.sign_ins+1`,
      [identity.memberId]);
    }
    await client.query("COMMIT");
    void pruneOldUsageData().catch(error => req.log?.warn({ err: error }, "Member usage data retention cleanup failed"));
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ ok: true });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    req.log?.error({ err: error }, "Could not record member activity session");
    res.status(500).json({ error: "Activity could not be recorded." });
  } finally {
    client.release();
  }
});

router.post("/collectors/activity/heartbeat", async (req, res): Promise<void> => {
  const identity = activityIdentity(req);
  if (!identity) { res.status(401).json({ error: "Sign in to continue." }); return; }
  if (typeof req.body?.isActive !== "boolean") {
    res.status(400).json({ error: "Choose whether the app is currently active." });
    return;
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const found = await client.query<{ member_id: string; last_heartbeat: Date; is_active: boolean }>(`
      SELECT member_id,last_heartbeat,is_active
      FROM member_activity_sessions WHERE session_hash=$1 FOR UPDATE`,
    [identity.sessionHash]);
    const session = found.rows[0];
    if (!session || session.member_id !== identity.memberId) {
      await client.query("ROLLBACK");
      res.status(404).json({ error: "Activity session was not found." });
      return;
    }
    const now = new Date();
    const seconds = session.is_active ? activitySeconds(new Date(session.last_heartbeat), now) : 0;
    await client.query(`
      UPDATE member_activity_sessions
      SET last_heartbeat=$2,is_active=$3
      WHERE session_hash=$1`, [identity.sessionHash, now, req.body.isActive]);
    if (seconds > 0) {
      await client.query(`
        INSERT INTO member_activity_weeks(member_id,week_start,sign_ins,active_seconds)
        VALUES($1,$2,0,$3)
        ON CONFLICT(member_id,week_start)
        DO UPDATE SET active_seconds=member_activity_weeks.active_seconds+EXCLUDED.active_seconds`,
      [identity.memberId, weekStartUtc(now), seconds]);
    }
    await client.query("COMMIT");
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ ok: true });
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    req.log?.error({ err: error }, "Could not record member activity heartbeat");
    res.status(500).json({ error: "Activity could not be recorded." });
  } finally {
    client.release();
  }
});

router.post("/collectors/activity/feature", async (req, res): Promise<void> => {
  const identity = activityIdentity(req);
  if (!identity) { res.status(401).json({ error: "Sign in to continue." }); return; }
  const { eventId, feature } = req.body ?? {};
  if (typeof eventId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(eventId) ||
      !isMemberUsageFeature(feature)) {
    res.status(400).json({ error: "Choose a supported feature." });
    return;
  }
  try {
    const session = await pool.query<{ id: string }>(
      "SELECT id FROM collector_profiles WHERE id=$1", [identity.memberId]);
    if (!session.rowCount) { res.status(403).json({ error: "Complete your collector profile first." }); return; }
    const trackedSession = await pool.query<{ member_id: string }>(
      "SELECT member_id FROM member_activity_sessions WHERE session_hash=$1", [identity.sessionHash]);
    if (trackedSession.rows[0]?.member_id !== identity.memberId) {
      res.status(404).json({ error: "Activity session was not found." });
      return;
    }
    await pool.query(`
      INSERT INTO member_feature_visits(event_id,member_id,week_start,feature,visited_at)
      VALUES($1,$2,date_trunc('week',now() AT TIME ZONE 'UTC')::date,$3,now())
      ON CONFLICT(event_id) DO NOTHING`,
    [eventId, identity.memberId, feature]);
    void pruneOldUsageData().catch(error => req.log?.warn({ err: error }, "Member usage data retention cleanup failed"));
    res.setHeader("Cache-Control", "private, no-store");
    res.json({ ok: true });
  } catch (error) {
    req.log?.error({ err: error }, "Could not record member feature visit");
    res.status(500).json({ error: "Activity could not be recorded." });
  }
});

router.get("/collectors/admin/usage-report", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "private, no-store");
  if (!await getAdminEmail(req)) {
    res.status(currentUserId(req) ? 403 : 401).json({ error: "Owner access is required." });
    return;
  }
  const weeks = req.query.weeks === undefined ? 12 : Number(req.query.weeks);
  if (!Number.isInteger(weeks) || !allowedWeeks.has(weeks)) {
    res.status(400).json({ error: "Choose 4, 12, 26, or 52 weeks." });
    return;
  }
  const currentWeek = weekStartUtc(new Date());
  const startWeek = usageReportStart(currentWeek, weeks);
  try {
    const weeklyRows = await pool.query<{
      member_id: string; name: string; week_start: string; sign_ins: number; active_seconds: number;
    }>(`
      SELECT p.id AS member_id,p.name,w.week_start::text,w.sign_ins,w.active_seconds
      FROM member_activity_weeks w
      JOIN collector_profiles p ON p.id=w.member_id
      WHERE w.week_start >= $1 AND w.week_start <= $2
      ORDER BY p.name,w.week_start DESC`, [startWeek, currentWeek]);
    const featureRows = await pool.query<{
      member_id: string; name: string; week_start: string; feature: string; visits: number;
    }>(`
      SELECT v.member_id,p.name,v.week_start::text,v.feature,COUNT(*)::int AS visits
      FROM member_feature_visits v
      JOIN collector_profiles p ON p.id=v.member_id
      WHERE v.week_start >= $1 AND v.week_start <= $2
      GROUP BY v.member_id,p.name,v.week_start,v.feature`, [startWeek, currentWeek]);

    const members = new Map<string, {
      memberId: string; name: string;
      weeks: Map<string, { weekStart: string; signIns: number; activeSeconds: number; features: Map<string, number> }>;
    }>();
    for (const row of weeklyRows.rows) {
      let member = members.get(row.member_id);
      if (!member) {
        member = { memberId: row.member_id, name: row.name, weeks: new Map() };
        members.set(row.member_id, member);
      }
      member.weeks.set(row.week_start, {
        weekStart: row.week_start,
        signIns: Number(row.sign_ins),
        activeSeconds: Number(row.active_seconds),
        features: new Map(),
      });
    }
    const featureCounts = new Map<string, number>();
    for (const row of featureRows.rows) {
      let member = members.get(row.member_id);
      if (!member) {
        member = { memberId: row.member_id, name: row.name, weeks: new Map() };
        members.set(row.member_id, member);
      }
      let week = member.weeks.get(row.week_start);
      if (!week) {
        week = { weekStart: row.week_start, signIns: 0, activeSeconds: 0, features: new Map() };
        member.weeks.set(row.week_start, week);
      }
      week.features.set(row.feature, Number(row.visits));
      featureCounts.set(row.feature, (featureCounts.get(row.feature) ?? 0) + Number(row.visits));
    }
    const resultMembers = [...members.values()].map(member => ({
      memberId: member.memberId,
      name: member.name,
      weeks: [...member.weeks.values()].sort((a, b) => b.weekStart.localeCompare(a.weekStart)).map(week => ({
        weekStart: week.weekStart,
        signIns: week.signIns,
        activeSeconds: week.activeSeconds,
        features: [...week.features.entries()].map(([feature, visits]) => ({ feature, visits }))
          .sort((a, b) => b.visits - a.visits),
      })),
    })).sort((a, b) =>
      b.weeks.reduce((sum, week) => sum + week.activeSeconds, 0) -
      a.weeks.reduce((sum, week) => sum + week.activeSeconds, 0));
    res.json({
      weeks,
      startWeek,
      endWeek: currentWeek,
      members: resultMembers,
      featureTotals: [...featureCounts.entries()].map(([feature, visits]) => ({ feature, visits }))
        .sort((a, b) => b.visits - a.visits),
    });
  } catch (error) {
    req.log?.error({ err: error }, "Could not load member usage report");
    res.status(500).json({ error: "Member usage report could not be loaded." });
  }
});

export default router;

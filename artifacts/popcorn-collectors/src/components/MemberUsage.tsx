import { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/react";
import { useLocation } from "wouter";
import {
  getGetMemberUsageReportQueryKey,
  getGetMyProfileQueryKey,
  recordMemberActivityHeartbeat,
  recordMemberFeatureVisit,
  startMemberActivitySession,
  useGetMyProfile,
  useGetMemberUsageReport,
} from "@workspace/api-client-react";
import type {
  MemberFeatureVisitInputFeature,
  MemberUsageEntry,
  MemberUsageFeature,
  MemberUsageWeek,
} from "@workspace/api-client-react";
import { Activity, AlertTriangle, Clock3, LogIn, RefreshCw, Users } from "lucide-react";
import "./member-usage.css";

const reportWeekOptions = [4, 12, 26, 52] as const;
const featureNames: Record<string, string> = {
  catalog: "Catalog browsing",
  bucket_details: "Bucket details",
  collection: "My collection",
  wishlist: "Wishlists",
  marketplace: "Marketplace",
  messages: "Messages",
  members: "Member directory",
  new_releases: "New releases",
  reseller_dashboard: "Reseller dashboard",
  orders: "Orders",
  account: "Account settings",
  owner_dashboard: "Owner dashboard",
  other: "Other app pages",
};

export function usageFeatureForPath(path: string): string {
  if (path === "/catalog") return "catalog";
  if (path.startsWith("/bucket/")) return "bucket_details";
  if (path === "/collection") return "collection";
  if (path === "/wishlist") return "wishlist";
  if (path === "/listings" || path === "/my-listings") return "marketplace";
  if (path === "/messages" || path.startsWith("/messages/")) return "messages";
  if (path === "/members" || path === "/leaderboard" || path.startsWith("/members/")) return "members";
  if (path === "/releases") return "new_releases";
  if (path === "/reseller" || path === "/reseller-rankings") return "reseller_dashboard";
  if (path === "/orders") return "orders";
  if (path === "/account") return "account";
  if (path === "/admin") return "owner_dashboard";
  return "other";
}

function newEventId() {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, char => {
    const random = Math.random() * 16 | 0;
    return (char === "x" ? random : (random & 0x3 | 0x8)).toString(16);
  });
}

export function MemberUsageTracker() {
  const { isLoaded, isSignedIn, sessionId } = useAuth();
  const [location] = useLocation();
  const { data: profile } = useGetMyProfile({
    query: { queryKey: getGetMyProfileQueryKey(), enabled: Boolean(isLoaded && isSignedIn) },
  });
  const startedRef = useRef("");
  const [readySession, setReadySession] = useState("");
  const lastVisitRef = useRef("");
  const heartbeatBusy = useRef(false);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !sessionId || !profile?.id) {
      startedRef.current = "";
      setReadySession("");
      return;
    }
    if (startedRef.current === sessionId) return;
    startedRef.current = sessionId;
    void startMemberActivitySession().then(() => setReadySession(sessionId)).catch(() => {
      startedRef.current = "";
    });
  }, [isLoaded, isSignedIn, sessionId, profile?.id]);

  useEffect(() => {
    if (!sessionId || readySession !== sessionId) return;
    const heartbeat = (isActive: boolean) => {
      if (heartbeatBusy.current) return;
      heartbeatBusy.current = true;
      void recordMemberActivityHeartbeat({ isActive }).catch(() => undefined).finally(() => {
        heartbeatBusy.current = false;
      });
    };
    const heartbeatForFocus = () => heartbeat(document.visibilityState === "visible" && document.hasFocus());
    const interval = window.setInterval(heartbeatForFocus, 60_000);
    document.addEventListener("visibilitychange", heartbeatForFocus);
    window.addEventListener("focus", heartbeatForFocus);
    window.addEventListener("blur", heartbeatForFocus);
    heartbeatForFocus();
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", heartbeatForFocus);
      window.removeEventListener("focus", heartbeatForFocus);
      window.removeEventListener("blur", heartbeatForFocus);
      heartbeat(false);
    };
  }, [sessionId, readySession]);

  useEffect(() => {
    if (!sessionId || readySession !== sessionId) return;
    const key = `${sessionId}:${location}`;
    if (lastVisitRef.current === key) return;
    lastVisitRef.current = key;
    void recordMemberFeatureVisit({
      eventId: newEventId(),
      feature: usageFeatureForPath(location) as MemberFeatureVisitInputFeature,
    })
      .catch(() => undefined);
  }, [sessionId, readySession, location]);
  return null;
}

function formatTime(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (!hours) return `${minutes} min`;
  return `${hours} hr ${remainingMinutes} min`;
}

function weekLabel(weekStart: string): string {
  return new Date(`${weekStart}T12:00:00Z`).toLocaleDateString(undefined, {
    timeZone: "UTC", month: "short", day: "numeric", year: "numeric",
  });
}

export function MemberUsageReport({ ownerId }: { ownerId?: string }) {
  const [weeks, setWeeks] = useState<number>(12);
  const reportParams = { weeks: weeks as 4 | 12 | 26 | 52 };
  const { data, isLoading, isError, refetch } = useGetMemberUsageReport(reportParams, {
    query: { queryKey: getGetMemberUsageReportQueryKey(reportParams), refetchInterval: 60_000, enabled: Boolean(ownerId) },
  });
  const totalSeconds = data?.members.reduce((sum, member) =>
    sum + member.weeks.reduce((memberSum, week) => memberSum + week.activeSeconds, 0), 0) ?? 0;
  const totalSignIns = data?.members.reduce((sum, member) =>
    sum + member.weeks.reduce((memberSum, week) => memberSum + week.signIns, 0), 0) ?? 0;
  const totalFeatureVisits = data?.featureTotals.reduce((sum, feature) => sum + feature.visits, 0) ?? 0;

  return <section className="member-usage-report surface" aria-labelledby="member-usage-heading">
    <div className="mu-heading">
      <div><span className="eyebrow">MEMBER ACTIVITY</span><h2 className="story" id="member-usage-heading">App usage</h2>
        <p>Weekly sign-ins, estimated active time, and feature-page visits. Usage tracking starts with this update; older activity is not available.</p></div>
      <label className="mu-period">Report period
        <select className="input-night" value={weeks} onChange={event => setWeeks(Number(event.target.value))}>
          {reportWeekOptions.map(option => <option key={option} value={option}>{option} weeks</option>)}
        </select>
      </label>
    </div>
    <div className="mu-totals">
      <div><Clock3 aria-hidden="true" /><span>Estimated active time</span><strong data-testid="usage-total-time">{formatTime(totalSeconds)}</strong></div>
      <div><LogIn aria-hidden="true" /><span>Sign-ins</span><strong data-testid="usage-total-logins">{totalSignIns}</strong></div>
      <div><Activity aria-hidden="true" /><span>Feature page visits</span><strong data-testid="usage-total-feature-visits">{totalFeatureVisits}</strong></div>
    </div>
    {isLoading ? <p className="mu-status">Loading member usage…</p>
      : isError ? <div className="mu-error" role="alert"><AlertTriangle /><span>Usage report could not be loaded.</span><button className="button-quiet" type="button" onClick={() => void refetch()}><RefreshCw size={15} /> Try again</button></div>
      : !data?.members.length ? <div className="mu-empty"><Users /><strong>No activity recorded for this period yet.</strong><span>Members begin appearing after they use the app.</span></div>
      : <>
        <div className="mu-features" data-testid="usage-feature-ranking"><strong>Most-used features</strong>
          {!data.featureTotals.length ? <span>No feature visits recorded yet.</span> : data.featureTotals.slice(0, 5).map((feature: MemberUsageFeature, index) =>
            <div key={feature.feature}><span>{index + 1}. {featureNames[feature.feature] ?? feature.feature}</span><b>{feature.visits}</b></div>)}
        </div>
        <div className="mu-table-wrap"><table className="mu-table">
          <thead><tr><th>Member</th><th>Active time</th><th>Sign-ins</th><th>Top feature</th><th /></tr></thead>
          <tbody>{data.members.map(member => {
            const activeSeconds = member.weeks.reduce((sum, week) => sum + week.activeSeconds, 0);
            const signIns = member.weeks.reduce((sum, week) => sum + week.signIns, 0);
            const featureCounts = new Map<string, number>();
            member.weeks.forEach(week => week.features.forEach(feature => featureCounts.set(feature.feature, (featureCounts.get(feature.feature) ?? 0) + feature.visits)));
            const topFeature = [...featureCounts.entries()].sort((a, b) => b[1] - a[1])[0];
            return <MemberUsageRow key={member.memberId} member={member} activeSeconds={activeSeconds} signIns={signIns} topFeature={topFeature ? featureNames[topFeature[0]] ?? topFeature[0] : "—"} />;
          })}</tbody>
        </table></div>
      </>}
    <p className="mu-footnote">Active time is estimated from one-minute heartbeats while the app tab is visible and focused. Each interval is capped at 90 seconds. Feature counts are page visits, not actions inside a page. Only the owner can see this report.</p>
  </section>;
}

function MemberUsageRow({ member, activeSeconds, signIns, topFeature }: {
  member: MemberUsageEntry; activeSeconds: number; signIns: number; topFeature: string;
}) {
  const [expanded, setExpanded] = useState(false);
  return <>
    <tr data-testid={`usage-member-${member.memberId}`}>
      <th scope="row">{member.name}</th><td>{formatTime(activeSeconds)}</td><td>{signIns}</td><td>{topFeature}</td>
      <td><button className="small-action" type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? "Hide weeks" : "Weekly details"}</button></td>
    </tr>
    {expanded && <tr className="mu-detail-row"><td colSpan={5}><div className="mu-weeks">
      {member.weeks.map(week => <article key={week.weekStart} data-testid={`usage-week-${member.memberId}-${week.weekStart}`}>
        <strong>Week of {weekLabel(week.weekStart)}</strong>
        <span>{week.signIns} sign-in{week.signIns === 1 ? "" : "s"}</span>
        <span>{formatTime(week.activeSeconds)} active</span>
        <span>{week.features.length ? week.features.map(feature => `${featureNames[feature.feature] ?? feature.feature}: ${feature.visits}`).join(" · ") : "No feature visits"}</span>
      </article>)}
    </div></td></tr>}
  </>;
}

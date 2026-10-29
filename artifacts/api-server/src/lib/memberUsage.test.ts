import assert from "node:assert/strict";
import { test } from "node:test";
import { activitySeconds, isMemberUsageFeature, usageReportStart, weekStartUtc } from "./memberUsage";

test("usage metrics use Monday-based UTC weeks", () => {
  assert.equal(weekStartUtc(new Date("2026-10-29T23:45:00Z")), "2026-10-26");
  assert.equal(weekStartUtc(new Date("2026-11-01T23:45:00Z")), "2026-10-26");
  assert.equal(usageReportStart("2026-10-26", 4), "2026-10-05");
});

test("active app time is nonnegative and capped to prevent idle overcount", () => {
  const start = new Date("2026-10-29T12:00:00Z");
  assert.equal(activitySeconds(start, new Date("2026-10-29T12:00:45Z")), 45);
  assert.equal(activitySeconds(start, new Date("2026-10-29T12:10:00Z")), 90);
  assert.equal(activitySeconds(start, new Date("2026-10-29T11:59:00Z")), 0);
});

test("feature visits accept only the explicit aggregate categories", () => {
  assert.equal(isMemberUsageFeature("marketplace"), true);
  assert.equal(isMemberUsageFeature("messages"), true);
  assert.equal(isMemberUsageFeature("/messages/secret-conversation"), false);
  assert.equal(isMemberUsageFeature("bucket:130"), false);
});

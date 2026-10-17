import assert from "node:assert/strict";
import { test } from "node:test";
import { isUpcomingRelease, releaseDay } from "./upcomingReleases";

test("only dates strictly after today qualify", () => {
  const today = "2026-10-17";
  assert.equal(isUpcomingRelease("2026-10-16", today), false);
  assert.equal(isUpcomingRelease("2026-10-17", today), false);
  assert.equal(isUpcomingRelease("2026-10-18", today), true);
  assert.equal(isUpcomingRelease("2027-01-01", today), true);
});

test("undated records do not imply an upcoming announcement", () => {
  assert.equal(isUpcomingRelease(null), false);
  assert.equal(isUpcomingRelease(undefined), false);
  assert.equal(isUpcomingRelease(""), false);
});

test("a bucket stops qualifying on its release day", () => {
  assert.equal(isUpcomingRelease("2026-10-18", "2026-10-17"), true);
  assert.equal(isUpcomingRelease("2026-10-18", "2026-10-18"), false);
});

test("the release-day boundary uses Eastern time, not server UTC", () => {
  assert.equal(releaseDay(new Date("2026-10-18T03:59:59Z")), "2026-10-17");
  assert.equal(releaseDay(new Date("2026-10-18T04:00:00Z")), "2026-10-18");
  assert.equal(releaseDay(new Date("2026-01-18T04:59:59Z")), "2026-01-17");
  assert.equal(releaseDay(new Date("2026-01-18T05:00:00Z")), "2026-01-18");
});

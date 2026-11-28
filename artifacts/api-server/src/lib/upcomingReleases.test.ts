import assert from "node:assert/strict";
import { test } from "node:test";
import { ANNOUNCED_DATE_TBA, isUpcomingRelease, isNewReleaseForMonth, releaseDay } from "./upcomingReleases";
import { isFutureReleaseDate, isPreorderAvailable } from "@workspace/api-zod/marketplace-policy";

test("preorder availability ends on the release date in Eastern time", () => {
  assert.equal(isFutureReleaseDate("2026-11-27", new Date("2026-11-27T03:59:59Z")), true);
  assert.equal(isFutureReleaseDate("2026-11-27", new Date("2026-11-27T05:00:00Z")), false);
  assert.equal(isFutureReleaseDate(null, new Date("2026-11-26T12:00:00Z")), false);
  assert.equal(isPreorderAvailable("bucket", "369", new Date("2026-11-27T03:59:59Z")), true);
  assert.equal(isPreorderAvailable("bucket", "369", new Date("2026-11-27T05:00:00Z")), false);
  assert.equal(isPreorderAvailable("bucket", "369", new Date("2026-11-28T12:00:00Z")), false);
  assert.equal(isPreorderAvailable("bucket", "367", new Date("2026-11-26T12:00:00Z")), false);
});

test("available re-releases with unknown exact dates appear only in their reported month, never upcoming emails", () => {
  const precision = "Available (reported 2026-11; exact release date unconfirmed)";
  assert.equal(isNewReleaseForMonth(null, "2026-11-12", precision), true);
  assert.equal(isNewReleaseForMonth(null, "2026-12-01", precision), false);
  assert.equal(isNewReleaseForMonth(null, "2027-11-12", precision), false);
  assert.equal(isUpcomingRelease(null, "2026-11-12", precision), false);
});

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

test("only explicitly announced TBA records qualify without an invented release date", () => {
  assert.equal(isUpcomingRelease(null, "2026-11-02", ANNOUNCED_DATE_TBA), true);
  assert.equal(isUpcomingRelease(null, "2026-11-02", "Unknown"), false);
  assert.equal(isUpcomingRelease("2026-11-02", "2026-11-02", ANNOUNCED_DATE_TBA), false);
  assert.equal(isUpcomingRelease("2026-11-01", "2026-11-02", ANNOUNCED_DATE_TBA), false);
});

test("the release-day boundary uses Eastern time, not server UTC", () => {
  assert.equal(releaseDay(new Date("2026-10-18T03:59:59Z")), "2026-10-17");
  assert.equal(releaseDay(new Date("2026-10-18T04:00:00Z")), "2026-10-18");
  assert.equal(releaseDay(new Date("2026-01-18T04:59:59Z")), "2026-01-17");
  assert.equal(releaseDay(new Date("2026-01-18T05:00:00Z")), "2026-01-18");
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { withdrawalPeriod } from "./listingWithdrawals";

test("withdrawal report uses UTC calendar quarters and exclusive year boundaries", () => {
  assert.deepEqual(withdrawalPeriod(2026), {
    start: new Date("2026-01-01T00:00:00Z"), end: new Date("2027-01-01T00:00:00Z"),
  });
  for (const quarter of [1, 2, 3, 4]) {
    const period = withdrawalPeriod(2026, quarter);
    assert.equal(period.start.getUTCMonth(), (quarter - 1) * 3);
    assert.equal(period.start.getUTCDate(), 1);
    assert.equal(period.start.getUTCHours(), 0);
    assert.equal(period.end.getUTCMonth(), (quarter * 3) % 12);
  }
  assert.equal(withdrawalPeriod(2026, 4).end.toISOString(), "2027-01-01T00:00:00.000Z");
  for (const [year, quarter] of [[2019, 1], [2101, 1], [2026, 0], [2026, 5], [2026, 1.5], [NaN, 1]]) {
    assert.throws(() => withdrawalPeriod(year, quarter));
  }
});

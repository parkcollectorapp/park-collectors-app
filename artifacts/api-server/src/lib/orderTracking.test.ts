import assert from "node:assert/strict";
import { test } from "node:test";
import type { PoolClient } from "@workspace/db";
import { OrderTrackingService } from "./orderTracking";
import { EasyPostTracking, type EasyPostTracker } from "./easyPostTracking";

const now = Date.parse("2026-11-11T12:00:00Z");
const viewer = { id: "buyer", admin: false };
const tracker: EasyPostTracker = {
  id: "trk_fixture", tracking_code: "94001111", carrier: "USPS", mode: "production", status: "in_transit",
  created_at: "2026-11-10T12:00:00Z", updated_at: "2026-11-11T11:00:00Z", est_delivery_date: "2026-11-13T12:00:00Z",
  tracking_details: [
    { status: "pre_transit", message: "Label created", datetime: "2026-11-10T12:00:00Z" },
    { status: "in_transit", message: "Arrived at facility", datetime: "2026-11-11T11:00:00Z", tracking_location: { city: "Orlando", state: "FL" } },
  ],
};
function sql(overrides: Record<string, unknown> = {}, authorized = true) {
  return { query: async (query: string, params: unknown[]) => {
    // Tracking cannot modify orders, seller payouts, collections or postage.
    assert.match(query, /^\s*SELECT /);
    assert.match(query, /buyer_id=\$2 OR seller_id=\$2/);
    assert.deepEqual(params, ["fixture", "buyer", false, false]);
    return { rows: authorized ? [{
      tracking_number: "94001111", carrier: "USPS", label_shipment_id: null,
      created_at: new Date(now - 86_400_000), state: "shipped", ...overrides,
    }] : [] };
  } } as unknown as Pick<PoolClient, "query">;
}
function provider(handler: (url: string, init: RequestInit) => unknown | Promise<unknown>) {
  return new EasyPostTracking(async (url, init) => {
    const result = await handler(String(url), init!);
    return result instanceof Response ? result : Response.json(result);
  }, () => "isolated-fixture-key");
}

test("creates only once; concurrent and repeated refreshes reuse tracking; history and ETA stay in app", async () => {
  let creates = 0, lists = 0, clock = now;
  const service = new OrderTrackingService(provider((url, init) => {
    if (init.method === "POST") {
      creates++;
      assert.deepEqual(JSON.parse(init.body as string), { tracker: { tracking_code: "94001111", carrier: "USPS" } });
      return tracker;
    }
    assert.match(url, /tracking_codes%5B%5D=94001111/);
    lists++;
    return { trackers: creates ? [tracker] : [] };
  }), () => clock);
  const values = await Promise.all(Array.from({ length: 5 }, () => service.forViewer(sql(), "fixture", viewer)));
  assert.equal(creates, 1); assert.equal(lists, 1);
  assert.equal(values[0].status, "in_transit");
  assert.equal(values[0].events[0].message, "Arrived at facility");
  assert.equal(values[0].events[0].location, "Orlando, FL");
  assert.equal(values[0].estimatedDelivery, "2026-11-13T12:00:00.000Z");
  await service.forViewer(sql(), "fixture", viewer);
  assert.equal(lists, 1);
  clock += 61_000;
  await service.forViewer(sql(), "fixture", viewer);
  assert.equal(lists, 2); assert.equal(creates, 1);
});

test("a fresh process retrieves the provider's durable tracker without creating again", async () => {
  const p = provider((_url, init) => {
    assert.equal(init.method, "GET");
    return { trackers: [tracker] };
  });
  await new OrderTrackingService(p, () => now).forViewer(sql(), "fixture", viewer);
  await new OrderTrackingService(p, () => now).forViewer(sql(), "fixture", viewer);
});

test("purchased labels reuse their included tracker without listing or registration", async () => {
  const service = new OrderTrackingService(provider((url, init) => {
    assert.equal(init.method, "GET"); assert.match(url, /\/shipments\/shp_fixture$/);
    return { tracker: { ...tracker, status: "delivered" } };
  }), () => now);
  const result = await service.forViewer(sql({ label_shipment_id: "shp_fixture" }), "fixture", viewer);
  assert.equal(result.status, "delivered");
});

test("legacy tracking numbers with spaces reuse the label tracker without registration", async () => {
  const service = new OrderTrackingService(provider((url, init) => {
    assert.equal(init.method, "GET");
    assert.match(url, /\/shipments\/shp_fixture$/);
    return { tracker };
  }), () => now);
  const result = await service.forViewer(sql({
    tracking_number: " 9400\t1111 ", label_shipment_id: "shp_fixture",
  }), "fixture", viewer);
  assert.equal(result.status, "in_transit");
});

test("changed tracking numbers never show the previous label's shipment", async () => {
  const service = new OrderTrackingService(provider((url, init) => {
    assert.equal(init.method, "GET");
    return url.includes("/shipments/") ? { tracker: { ...tracker, tracking_code: "old-number" } } : { trackers: [tracker] };
  }), () => now);
  assert.equal((await service.forViewer(sql({ label_shipment_id: "shp_fixture" }), "fixture", viewer)).status, "in_transit");
});

test("test-mode carrier results are explicitly marked as simulations", async () => {
  const service = new OrderTrackingService(provider(() => ({ trackers: [{ ...tracker, mode: "test" }] })), () => now);
  assert.equal((await service.forViewer(sql(), "fixture", viewer)).testMode, true);
});

test("missing tracking and unauthorized requests never reach the provider, including with warm cache", async () => {
  let calls = 0;
  const service = new OrderTrackingService(provider(() => { calls++; return { trackers: [tracker] }; }), () => now);
  const waiting = await service.forViewer(sql({ tracking_number: null }), "fixture", viewer);
  assert.equal(waiting.status, "unknown"); assert.deepEqual(waiting.events, []); assert.equal(calls, 0);
  await service.forViewer(sql(), "fixture", viewer);
  await assert.rejects(service.forViewer(sql({}, false), "fixture", viewer), { status: 404 });
  assert.equal(calls, 1);
});

test("unsupported carriers do not register paid trackers", async () => {
  const service = new OrderTrackingService(provider(() => { throw Error("must not call"); }), () => now);
  await assert.rejects(service.forViewer(sql({ carrier: "Unknown" }), "fixture", viewer), { status: 400 });
});

test("old, delivered, released and cancelled orders never register a new tracker", async () => {
  const service = new OrderTrackingService(provider((_url, init) => {
    assert.equal(init.method, "GET");
    return { trackers: [] };
  }), () => now);
  for (const overrides of [{ created_at: new Date(now - 100 * 86_400_000) }, { state: "delivered" }, { state: "released" }, { state: "cancelled" }]) {
    const result = await service.forViewer(sql(overrides), "fixture", viewer);
    assert.equal(result.status, "unknown"); assert.match(result.message!, /No new tracking charge/);
  }
});

test("carrier lookup failure never falls through to paid tracker creation; errors are sanitized", async () => {
  for (const status of [401, 402, 429, 503]) {
    const service = new OrderTrackingService(provider((_url, init) => {
      assert.equal(init.method, "GET");
      return Response.json({ error: "secret provider detail" }, { status });
    }), () => now);
    await assert.rejects(service.forViewer(sql(), "fixture", viewer), error => {
      assert.equal((error as { status: number }).status, 503);
      assert.doesNotMatch((error as Error).message, /secret provider detail/);
      return true;
    });
  }
});

test("unknown creation outcome is reconciled by lookup before any later creation", async () => {
  let registered = false, creates = 0;
  const service = new OrderTrackingService(provider((_url, init) => {
    if (init.method === "POST") { registered = true; creates++; throw Error("timeout after registration"); }
    return { trackers: registered ? [tracker] : [] };
  }), () => now);
  await assert.rejects(service.forViewer(sql(), "fixture", viewer), { status: 503 });
  assert.equal((await service.forViewer(sql(), "fixture", viewer)).status, "in_transit");
  assert.equal(creates, 1);
});

test("missing key, malformed lists and mismatched tracker responses fail explicitly", async () => {
  const missing = new EasyPostTracking(async () => { throw Error("no network"); }, () => undefined);
  await assert.rejects(new OrderTrackingService(missing, () => now).forViewer(sql(), "fixture", viewer), { status: 503 });
  for (const response of [{}, { trackers: [{ ...tracker, id: "invalid" }] }]) {
    const service = new OrderTrackingService(provider(() => response), () => now);
    await assert.rejects(service.forViewer(sql(), "fixture", viewer), { status: 503 });
  }
});

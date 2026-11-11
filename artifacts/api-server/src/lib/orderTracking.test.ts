import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import type { PoolClient } from "@workspace/db";
import { OrderTrackingService } from "./orderTracking";

afterEach(() => mock.restoreAll());

function sql(tracking: string | null = "94001111", authorized = true) {
  return { query: async (query: string, params: unknown[]) => {
    assert.match(query, /^\s*SELECT /);
    assert.match(query, /buyer_id=\$2 OR seller_id=\$2/);
    assert.deepEqual(params, ["fixture", "buyer", false]);
    return { rows: authorized ? [{ tracking_number: tracking }] : [] };
  } } as unknown as Pick<PoolClient, "query">;
}
const viewer = { id: "buyer", admin: false };

test("tracking never calls EasyPost or any other external service, including repeated refreshes", async () => {
  const network = mock.method(globalThis, "fetch", async () => { throw Error("Unexpected external tracking lookup"); });
  const service = new OrderTrackingService();
  for (let i = 0; i < 3; i++) {
    const result = await service.forViewer(sql(), "fixture", viewer);
    assert.equal(result.status, "not_connected");
    assert.match(result.message!, /direct carrier connection/);
    assert.match(result.message!, /No paid tracking lookup/);
    assert.deepEqual(result.events, []);
    assert.equal(result.estimatedDelivery, null);
    assert.equal(result.updatedAt, null);
  }
  assert.equal(network.mock.callCount(), 0);
});
test("orders without a tracking number retain their waiting state without fabricated scans", async () => {
  const result = await new OrderTrackingService().forViewer(sql(null), "fixture", viewer);
  assert.equal(result.status, "unknown");
  assert.match(result.message!, /hasn’t been added/);
  assert.deepEqual(result.events, []);
});
test("unrelated members cannot retrieve tracking information", async () => {
  await assert.rejects(new OrderTrackingService().forViewer(sql(null, false), "fixture", viewer), error => {
    assert.equal((error as { status: number }).status, 404);
    return true;
  });
});

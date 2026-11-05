import assert from "node:assert/strict";
import { mock, test } from "node:test";
import express from "express";

mock.module("@workspace/db", { namedExports: {
  bucketsTable: {}, collectorProfilesTable: {},
  db: { select: () => ({ from: async () => [] }) },
  pool: { query: async () => ({ rows: [{ count: 51 }] }) },
} });
mock.module("../lib/collectorAccess", { namedExports: { currentUserId: () => null } });
mock.module("../lib/membershipAccess", { namedExports: { getMembership: async () => null } });
mock.module("../lib/catalogDesignStore", { namedExports: {
  loadCatalogDesigns: async () => ({ groupCatalogRecords: () => [] }),
} });
const { default: router } = await import("./membership");

test("public status advertises free membership and no legacy endpoint can create a charge", async () => {
  const app = express().use(router);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  const address = server.address() as { port: number };
  const base = `http://127.0.0.1:${address.port}`;
  try {
    const status = await fetch(`${base}/membership/status`).then(r => r.json()) as {
      profileCount: number; monthlyPrice: string; checkoutAvailable: boolean;
      plans: { monthly: { available: boolean } };
    };
    assert.equal(status.profileCount, 51);
    assert.equal(status.monthlyPrice, "$0");
    assert.equal(status.checkoutAvailable, false);
    assert.equal(status.plans.monthly.available, false);
    for (const path of ["checkout", "verify", "portal"]) {
      const response = await fetch(`${base}/membership/${path}`, { method: "POST" });
      assert.equal(response.status, 410);
      const body = await response.json() as { error: string };
      assert.match(body.error, /free for everyone/);
    }
    assert.equal((await fetch(`${base}/membership/me`)).status, 401);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
});

import assert from "node:assert/strict";
import { mock, test } from "node:test";
import * as tables from "@workspace/db/schema";

const proxy = mock.fn(async () => ({ ok: true }));
const writes: Record<string, unknown>[] = [];
const currentDesign = {
  id: "fixture-design", name: "Fixture confirmed new design",
  releaseDate: "2999-01-01", destination: "Fixture destination",
  park: "Fixture park", imageUrl: null, releases: [{ id: "fixture-design" }],
};
const original = {
  id: 1, memberId: "fixture-member", bucketId: "fixture-design",
  attempts: 0, status: "pending", email: "fixture@example.invalid",
  releaseEmails: true, newDesignConfirmedAt: new Date(),
  newDesignConfirmedBy: "fixture-owner", confirmedDesignReleaseIds: ["fixture-design"],
};
type Delivery = Omit<typeof original, "newDesignConfirmedAt" | "newDesignConfirmedBy" | "confirmedDesignReleaseIds"> & {
  newDesignConfirmedAt: Date | null; newDesignConfirmedBy: string | null;
  confirmedDesignReleaseIds: string[] | null;
};
let due: Delivery[] = [];
let designs: typeof currentDesign[] = [currentDesign];
const database = {
  update: () => ({
    set: (value: Record<string, unknown>) => {
      writes.push(value);
      return { where: () => Object.assign(Promise.resolve(), {
        returning: async () => [{ id: 1 }],
      }) };
    },
  }),
  select: () => ({
    from: (table: unknown) => table === tables.bucketsTable ? Promise.resolve([]) : {
      innerJoin: () => ({ where: () => ({ orderBy: () => ({ limit: async () => due }) }) }),
    },
  }),
};
mock.module("@workspace/db", { namedExports: { ...tables, db: database } });
let profileComplete = true;
mock.module(new URL("./collectorProfileAccess.ts", import.meta.url).href, {
  namedExports: { hasCompletedCollectorProfile: async () => profileComplete },
});
mock.module(new URL("./resendTransport.ts", import.meta.url).href, { namedExports: {
  proxyResend: proxy,
} });
mock.module(new URL("./catalogDesignStore.ts", import.meta.url).href, { namedExports: {
  loadCatalogDesigns: async () => ({ upcomingDesigns: () => designs }),
} });
const { deliverPendingAlerts } = await import("./releaseAlerts");

test("worker never emails an unconfirmed or changed design, and respects member preferences", async t => {
  for (const [name, patch] of [
    ["legacy delivery without confirmation", { newDesignConfirmedAt: null, newDesignConfirmedBy: null, confirmedDesignReleaseIds: null }],
    ["missing owner", { newDesignConfirmedBy: null }],
    ["missing reviewed releases", { confirmedDesignReleaseIds: null }],
    ["a regrouped design", { confirmedDesignReleaseIds: ["old-release", "fixture-design"] }],
    ["an opted-out member", { releaseEmails: false }],
    ["a member without email", { email: " " }],
  ] as [string, Partial<Delivery>][]) {
    await t.test(name, async () => {
      writes.length = 0; proxy.mock.resetCalls(); designs = [currentDesign];
      due = [{ ...original, ...patch }];
      await deliverPendingAlerts();
      assert.equal(proxy.mock.callCount(), 0);
      assert.ok(writes.some(value => value.status === "skipped"));
    });
  }
  await t.test("design no longer in upcoming feed", async () => {
    writes.length = 0; proxy.mock.resetCalls(); due = [original]; designs = [];
    await deliverPendingAlerts();
    assert.equal(proxy.mock.callCount(), 0);
    assert.ok(writes.some(value => value.status === "skipped"));
  });
  await t.test("confirmed unchanged design sends exactly once through Resend", async () => {
    const oldSender = process.env.POPCORN_RELEASES_FROM;
    const oldUrl = process.env.POPCORN_APP_URL;
    process.env.POPCORN_RELEASES_FROM = "fixture@example.invalid";
    process.env.POPCORN_APP_URL = "https://fixture.example.com";
    try {
      writes.length = 0; proxy.mock.resetCalls(); designs = [currentDesign]; due = [original];
      await deliverPendingAlerts();
      assert.equal(proxy.mock.callCount(), 1);
      assert.ok(writes.some(value => value.status === "sent"));
    } finally {
      if (oldSender === undefined) delete process.env.POPCORN_RELEASES_FROM;
      else process.env.POPCORN_RELEASES_FROM = oldSender;
      if (oldUrl === undefined) delete process.env.POPCORN_APP_URL;
      else process.env.POPCORN_APP_URL = oldUrl;
    }
  });
  await t.test("pending or paused members do not receive release emails",async () => {
    writes.length = 0;proxy.mock.resetCalls();designs=[currentDesign];due=[original];
    profileComplete=false;
    try {
      await deliverPendingAlerts();
      assert.equal(proxy.mock.callCount(),0);
      assert.ok(writes.some(value=>value.status==="skipped"));
    } finally {profileComplete=true;}
  });
});

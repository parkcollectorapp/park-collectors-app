import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, mock, test } from "node:test";
import express, { type Request } from "express";
import { eq, sql } from "drizzle-orm";
import { db, pool, collectorProfilesTable } from "@workspace/db";
import * as designStore from "../lib/catalogDesignStore";

const createUserId = "my-profile-new-user";
const existingUserId = "my-profile-existing-user";
const unrelatedUserId = "my-profile-unrelated-user";
const missingProfileUserId = "my-profile-missing-user";
const usersWithoutPrimaryEmail = new Set<string>();
const getUser = mock.fn(async (id: string) => ({
  primaryEmailAddress: usersWithoutPrimaryEmail.has(id)
    ? null
    : { emailAddress: `${id}@example.invalid` },
}));

mock.module("@clerk/express", {
  namedExports: {
    getAuth: (req: Request) => ({ userId: req.get("x-test-user") ?? null }),
    clerkClient: { users: { getUser } },
  },
});
mock.module(new URL("../lib/catalogDesignStore.ts", import.meta.url).href, {
  namedExports: { ...designStore, seedPreviouslyConfirmedDesign: async () => {} },
});
mock.module(new URL("../lib/releaseAlerts.ts", import.meta.url).href, {
  namedExports: {
    startReleaseAlertWorker: () => {},
    wakeReleaseAlertWorker: () => {},
  },
});
// Keep this profile/privacy suite inside its existing rollback-only transaction.
// Actual enrollment ordering and the first-50 boundary are tested separately.
mock.module(new URL("../lib/membershipEnrollment.ts", import.meta.url).href, {
  namedExports: {
    TradingAgreementRequired: class TradingAgreementRequired extends Error {},
    saveCollectorProfile: async (input: Parameters<typeof import("../lib/membershipEnrollment").saveCollectorProfile>[0]) => {
      const {id,...details} = input;
      await db.insert(collectorProfilesTable).values({...input,groupConfirmed:true})
        .onConflictDoUpdate({target:collectorProfilesTable.id,set:{...details,groupConfirmed:true}});
    },
  },
});

after(async () => {
  mock.restoreAll();
  await pool.end();
});

const joinedAt = new Date("2026-01-01T12:00:00.000Z");
const existingProfiles = [
  {
    id: existingUserId,
    name: "Existing authenticated collector",
    memberNumber: null,
    stripeCustomerId: null,
    emailMessages: true,
    email: `${existingUserId}@example.invalid`,
    memberType: "Collector" as const,
    collectionVisibilityInitializedAt: null,
    phone: "existing-phone",
    joinedAt,
    shareCollection: false,
    wishlistPrivate: false,
    showContact: false,
    releaseEmails: false,
    groupConfirmed: true,
    legacyFoundingMember: false,
    legacyFreeAccessUntil: null,
  },
  {
    id: unrelatedUserId,
    name: "Unrelated collector",
    memberNumber: null,
    stripeCustomerId: null,
    emailMessages: true,
    email: `${unrelatedUserId}@example.invalid`,
    memberType: null,
    collectionVisibilityInitializedAt: null,
    phone: "unrelated-phone",
    joinedAt,
    shareCollection: true,
    wishlistPrivate: false,
    showContact: true,
    releaseEmails: true,
    groupConfirmed: true,
    legacyFoundingMember: false,
    legacyFreeAccessUntil: null,
  },
];

const saveBody = {
  name: "Updated collector",
  memberType: "Disney Shopper",
  phone: "updated-phone",
  groupConfirmed: true,
  shareCollection: true,
  wishlistPrivate: true,
  showContact: false,
  releaseEmails: false,
};

test("GET and PUT /api/collectors/me enforce identity and save privacy preferences", async (t) => {
  const rollback = new Error("rollback isolated my-profile API fixtures");
  await assert.rejects(db.transaction(async (tx) => {
    await tx.execute(sql`
      CREATE TEMP TABLE collector_profiles
      (LIKE public.collector_profiles INCLUDING DEFAULTS INCLUDING INDEXES)
      ON COMMIT DROP
    `);
    await tx.execute(sql`SET LOCAL search_path TO pg_temp`);
    const [location] = (await tx.execute(sql`
      SELECT 'collector_profiles'::regclass::oid =
        'pg_temp.collector_profiles'::regclass::oid AS isolated
    `)).rows;
    assert.equal(location.isolated, true, "profile requests must use only the temporary table");
    await tx.insert(collectorProfilesTable).values(existingProfiles);

    const select = mock.method(db, "select", tx.select.bind(tx));
    const insert = mock.method(db, "insert", tx.insert.bind(tx));
    let server: ReturnType<typeof createServer> | undefined;
    try {
      const { default: collectors } = await import("./collectors");
      const app = express();
      app.use(express.json());
      app.use("/api", collectors);
      server = createServer(app);
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const address = server.address();
      assert.ok(address && typeof address === "object");
      const endpoint = `http://127.0.0.1:${address.port}/api/collectors/me`;
      const request = (method: "GET" | "PUT", userId: string | null, body?: unknown) =>
        fetch(endpoint, {
          method,
          headers: {
            ...(userId === null ? {} : { "x-test-user": userId }),
            ...(method === "PUT" ? { "content-type": "application/json" } : {}),
          },
          ...(method === "PUT" ? { body: JSON.stringify(body) } : {}),
        });

      await t.test("anonymous GET and PUT are denied before database or identity-provider access", async () => {
        const beforeReads = select.mock.callCount();
        const beforeWrites = insert.mock.callCount();
        const beforeLookups = getUser.mock.callCount();
        for (const method of ["GET", "PUT"] as const) {
          const response = await request(method, null, saveBody);
          assert.equal(response.status, 401);
          assert.deepEqual(await response.json(), { error: "Sign in is required." });
        }
        assert.equal(select.mock.callCount(), beforeReads);
        assert.equal(insert.mock.callCount(), beforeWrites);
        assert.equal(getUser.mock.callCount(), beforeLookups);
      });

      await t.test("authenticated GET for a missing profile returns 404 without touching unrelated profiles", async () => {
        const beforeReads = select.mock.callCount();
        const beforeWrites = insert.mock.callCount();
        const beforeLookups = getUser.mock.callCount();
        const beforeProfiles = await tx.select().from(collectorProfilesTable);

        const response = await request("GET", missingProfileUserId);

        assert.equal(response.status, 404);
        assert.deepEqual(await response.json(), { error: "Collector profile not found." });
        assert.equal(select.mock.callCount(), beforeReads + 1,
          "the request should make only the authenticated profile lookup");
        assert.equal(insert.mock.callCount(), beforeWrites,
          "a missing-profile GET must not create or change a profile");
        assert.equal(getUser.mock.callCount(), beforeLookups,
          "a missing-profile GET must not need an identity-provider lookup");
        assert.deepEqual(await tx.select().from(collectorProfilesTable), beforeProfiles,
          "unrelated collector profiles must remain unchanged");
      });

      await t.test("GET returns only the authenticated collector's profile", async () => {
        const response = await request("GET", existingUserId);
        assert.equal(response.status, 200);
        assert.deepEqual(await response.json(), {
          id: existingUserId,
          memberType: "Collector",
          name: "Existing authenticated collector",
          email: `${existingUserId}@example.invalid`,
          phone: "existing-phone",
          joinedAt: joinedAt.toISOString(),
          wishlistPrivate: false,
          shareCollection: false,
          showContact: false,
          releaseEmails: false,
          isAdmin: false,
        });
      });

      await t.test("PUT creates a profile with identity-provider email and saved privacy choices", async () => {
        const response = await request("PUT", createUserId, {
          ...saveBody,
          id: unrelatedUserId,
          email: "spoofed@example.invalid",
        });
        assert.equal(response.status, 200);
        const result = await response.json() as Record<string, unknown>;
        assert.equal(result.id, createUserId);
        assert.equal(result.email, `${createUserId}@example.invalid`);
        assert.equal(result.name, saveBody.name);
        assert.equal(result.phone, saveBody.phone);
        assert.equal(result.shareCollection, saveBody.shareCollection);
        assert.equal(result.wishlistPrivate, true);
        assert.equal(result.showContact, saveBody.showContact);
        assert.equal(result.releaseEmails, saveBody.releaseEmails);
        assert.equal(result.isAdmin, false);
        assert.equal(getUser.mock.calls.at(-1)?.arguments[0], createUserId);
        const [created] = await tx.select().from(collectorProfilesTable)
          .where(eq(collectorProfilesTable.id, createUserId));
        assert.ok(created);
        assert.equal(created.groupConfirmed, true);
        assert.equal(created.shareCollection, saveBody.shareCollection);
        assert.equal(created.wishlistPrivate, true);
        assert.equal(created.showContact, saveBody.showContact);
        assert.equal(created.releaseEmails, saveBody.releaseEmails);
        assert.deepEqual(await (await request("GET", createUserId)).json(), result);
      });

      await t.test("PUT updates the authenticated profile without changing another collector", async () => {
        const body = {
          ...saveBody,
          name: "Privacy choices changed",
          phone: "new-existing-phone",
          shareCollection: false,
          showContact: true,
          releaseEmails: true,
        };
        const response = await request("PUT", existingUserId, body);
        assert.equal(response.status, 200);
        const result = await response.json() as Record<string, unknown>;
        assert.equal(result.id, existingUserId);
        assert.equal(result.email, `${existingUserId}@example.invalid`);
        assert.equal(result.name, body.name);
        assert.equal(result.phone, body.phone);
        assert.equal(result.shareCollection, body.shareCollection);
        assert.equal(result.showContact, body.showContact);
        assert.equal(result.releaseEmails, body.releaseEmails);
        assert.equal(getUser.mock.calls.at(-1)?.arguments[0], existingUserId);
        const [updated] = await tx.select().from(collectorProfilesTable)
          .where(eq(collectorProfilesTable.id, existingUserId));
        assert.ok(updated);
        assert.equal(updated.shareCollection, body.shareCollection);
        assert.equal(updated.showContact, body.showContact);
        assert.equal(updated.releaseEmails, body.releaseEmails);
        const [unrelated] = await tx.select().from(collectorProfilesTable)
          .where(eq(collectorProfilesTable.id, unrelatedUserId));
        assert.deepEqual(unrelated, existingProfiles[1]);
        assert.deepEqual(await (await request("GET", existingUserId)).json(), result);
      });

      await t.test("PUT rejects a missing primary email without creating or changing a profile", async () => {
        const missingEmailUserId = "my-profile-no-primary-email";
        const before = await tx.select().from(collectorProfilesTable);
        usersWithoutPrimaryEmail.add(missingEmailUserId);
        usersWithoutPrimaryEmail.add(existingUserId);
        try {
          for (const userId of [missingEmailUserId, existingUserId]) {
            const response = await request("PUT", userId, {
              ...saveBody,
              name: "Must not be saved",
            });
            assert.equal(response.status, 400);
            assert.deepEqual(await response.json(), {
              error: "A verified email address is required.",
            });
            assert.deepEqual(await tx.select().from(collectorProfilesTable), before);
          }
        } finally {
          usersWithoutPrimaryEmail.delete(missingEmailUserId);
          usersWithoutPrimaryEmail.delete(existingUserId);
        }
      });

      await t.test("PUT requires explicit Facebook-group confirmation", async () => {
        const before = await tx.select().from(collectorProfilesTable);
        const lookups = getUser.mock.callCount();
        for (const body of [
          { ...saveBody, groupConfirmed: false },
          (({ groupConfirmed: _groupConfirmed, ...withoutConfirmation }) => withoutConfirmation)(saveBody),
        ]) {
          const response = await request("PUT", createUserId, body);
          assert.equal(response.status, 400);
          assert.deepEqual(await tx.select().from(collectorProfilesTable), before);
        }
        assert.equal(getUser.mock.callCount(), lookups);
      });
    } finally {
      if (server) {
        await new Promise<void>((resolve, reject) => {
          server!.close(error => error ? reject(error) : resolve());
          server!.closeAllConnections();
        });
      }
      select.mock.restore();
      insert.mock.restore();
    }
    throw rollback;
  }), error => error === rollback);
});

test("collector API does not send a second response after upstream auth rejects a request", async () => {
  const { default: collectors } = await import("./collectors");
  const app = express();
  app.use("/api/collectors", (_req, res, next) => {
    res.status(401).json({ error: "Unauthorized" });
    next();
  });
  app.use("/api", collectors);
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");

  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/collectors/me`);
    assert.equal(response.status, 401);
    assert.deepEqual(await response.json(), { error: "Unauthorized" });
  } finally {
    server.close();
    await once(server, "close");
  }
});

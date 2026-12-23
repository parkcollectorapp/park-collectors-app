import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { after, mock, test } from "node:test";
import express, { type Request } from "express";
import { sql } from "drizzle-orm";
import { PreviewDesignSeparationResponse, SeparateCatalogDesignResponse } from "@workspace/api-zod";
import { db, pool, catalogDesignHistoryTable } from "@workspace/db";
import * as designStore from "../lib/catalogDesignStore";

// Only the identity provider and unrelated startup side effects are mocked.
// The route, owner-email policy, response schema, and SQL pagination stay real.
// These mocks are process-local; run with test:design-history-api (Node 24).
const ownerId = "history-test-owner";
const ownerEmail = "history-owner@example.invalid";
const getUser = mock.fn(async (id: string) => ({
  primaryEmailAddress: {
    emailAddress: id === ownerId ? ownerEmail : "collector@example.invalid",
  },
}));
const restoreCombination = mock.fn(async (_historyId: number, _ownerId: string) => []);
let separationDesigns: Array<Record<string, unknown>> = [];
const separationGroups = [
  { canonicalId: "separation-unrated-a", releaseIds: ["separation-unrated-a"] },
  { canonicalId: "separation-unrated-b", releaseIds: ["separation-unrated-b"] },
];
function separationDesign(id: string): Record<string, unknown> {
  return {
    id,
    name: `Fixture ${id}`,
    year: 2024,
    releaseDate: null,
    destination: "Fixture destination",
    park: "Fixture park",
    notes: "",
    characters: [],
    seasons: [],
    festivals: [],
    imageUrl: null,
    isNew: false,
    datePrecision: "year",
    verification: null,
    owned: false,
    releases: [{
      id,
      name: `Fixture ${id}`,
      year: 2024,
      releaseDate: null,
      destination: "Fixture destination",
      park: "Fixture park",
      datePrecision: "year",
      notes: "",
      verification: null,
      characters: [],
      seasons: [],
      festivals: [],
      owned: false,
      imageUrl: null,
    }],
  };
}
mock.module("@clerk/express", {
  namedExports: {
    getAuth: (req: Request) => ({ userId: req.get("x-test-user") ?? null }),
    clerkClient: { users: { getUser } },
  },
});
mock.module(new URL("../lib/catalogDesignStore.ts", import.meta.url).href, {
  namedExports: { ...designStore, seedPreviouslyConfirmedDesign: async () => {} },
});
mock.module(new URL("../lib/catalogDesignSeparation.ts", import.meta.url).href, {
  namedExports: {
    previewDesignSeparation: async () => ({ reviewToken: "test", designs: separationDesigns }),
    separateDesign: async () => separationDesigns,
    restoreCombinationFromHistory: restoreCombination,
    seedSweetheartsRedSeparation: async () => false,
  },
});
mock.module(new URL("../lib/releaseAlerts.ts", import.meta.url).href, {
  namedExports: {
    startReleaseAlertWorker: () => {},
    wakeReleaseAlertWorker: () => {},
  },
});

after(async () => {
  mock.restoreAll();
  await pool.end();
});

function fixture(id: number) {
  const canonicalId = `history-fixture-${id}-a`;
  return {
    id,
    confirmedBy: ownerId,
    // Deliberately tied timestamps: insertion IDs must break ties reliably.
    confirmedAt: new Date("2026-01-01T12:00:00.000Z"),
    canonicalId,
    releases: [
      {
        id: canonicalId, name: `Fixture ${id} A`, year: 2024,
        releaseDate: null, destination: "Fixture destination", park: "Fixture park",
        previousCanonicalId: canonicalId,
      },
      {
        id: `history-fixture-${id}-b`, name: `Fixture ${id} B`, year: 2025,
        releaseDate: "2025-06-01", destination: "Other destination", park: "Other park",
        previousCanonicalId: `history-fixture-${id}-b`,
      },
    ],
  };
}

type HistoryEntry = Omit<ReturnType<typeof fixture>, "confirmedAt"> & { confirmedAt: string };
type HistoryPage = { entries: HistoryEntry[]; hasMore: boolean };

function assertPrivate(response: globalThis.Response) {
  assert.equal(response.headers.get("cache-control"), "private, no-store");
}

test("GET /api/collectors/admin/design-history regression checks", async (t) => {
  const oldEmail = process.env.POPCORN_ADMIN_EMAIL;
  process.env.POPCORN_ADMIN_EMAIL = ownerEmail;
  t.after(() => {
    if (oldEmail === undefined) delete process.env.POPCORN_ADMIN_EMAIL;
    else process.env.POPCORN_ADMIN_EMAIL = oldEmail;
  });

  const rollback = new Error("rollback isolated history API fixtures");
  await assert.rejects(db.transaction(async (tx) => {
    // Shadow the real table on this connection, without reading its rows or
    // sharing its serial sequence. Explicit IDs leave real sequences untouched.
    // No production connection is used. The transaction always rolls back.
    await tx.execute(sql`
      CREATE TEMP TABLE catalog_design_history
      (LIKE public.catalog_design_history INCLUDING CONSTRAINTS) ON COMMIT DROP
    `);
    await tx.execute(sql`SET LOCAL search_path TO pg_temp`);
    const [location] = (await tx.execute(sql`
      SELECT pg_my_temp_schema()::regnamespace::text AS schema_name,
             'catalog_design_history'::regclass::oid =
             'pg_temp.catalog_design_history'::regclass::oid AS isolated
    `)).rows;
    assert.equal(location.isolated, true);
    assert.match(String(location.schema_name), /^pg_temp_/);

    const select = mock.method(db, "select", tx.select.bind(tx));
    const { default: collectors } = await import("./collectors");
    const app = express();
    app.use(express.json());
    app.use("/api", collectors);
    // This ephemeral server is only the test fixture, not the running service.
    const server = createServer(app);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const endpoint = `http://127.0.0.1:${address.port}/api/collectors/admin/design-history`;
    const apiBase = `http://127.0.0.1:${address.port}/api/collectors/admin`;
    const postSeparation = (path: string, body: unknown) =>
      fetch(`${apiBase}${path}`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-test-user": ownerId },
        body: JSON.stringify(body),
      });
    const restoreRequest = (id: string, user: string | null = ownerId) =>
      fetch(`${endpoint}/${id}/restore`, {
        method: "POST",
        headers: user === null ? {} : { "x-test-user": user },
      });
    const request = (query = "", user: string | null = ownerId) =>
      fetch(`${endpoint}${query}`, {
        headers: user === null ? {} : { "x-test-user": user },
      });
    const page = async (query = ""): Promise<HistoryPage> => {
      const response = await request(query);
      assert.equal(response.status, 200);
      assertPrivate(response);
      assert.match(response.headers.get("content-type") ?? "", /application\/json/);
      return response.json() as Promise<HistoryPage>;
    };

    try {
      // Private rows are present even for the denial tests, so a missing guard
      // cannot accidentally pass because the fixture happens to be empty.
      const fixtures = Array.from({ length: 57 }, (_, index) => fixture((index + 1) * 3));
      await tx.insert(catalogDesignHistoryTable).values(fixtures);

      await t.test("anonymous callers get 401 without querying private history", async () => {
        const reads = select.mock.callCount();
        const lookups = getUser.mock.callCount();
        const response = await request("", null);
        assert.equal(response.status, 401);
        assert.deepEqual(await response.json(), { error: "Owner access is required." });
        assert.equal(select.mock.callCount(), reads);
        assert.equal(getUser.mock.callCount(), lookups);
      });

      await t.test("signed-in non-owners get 403 without querying private history", async () => {
        const reads = select.mock.callCount();
        const response = await request("", "history-test-collector");
        assert.equal(response.status, 403);
        assert.deepEqual(await response.json(), { error: "Owner access is required." });
        assert.equal(select.mock.callCount(), reads);
        assert.equal(getUser.mock.calls.at(-1)?.arguments[0], "history-test-collector");
      });

      await t.test("restore route is owner-only and validates history IDs before mutation", async () => {
        const before = restoreCombination.mock.callCount();
        const anonymous = await restoreRequest("1", null);
        assert.equal(anonymous.status, 401);
        assertPrivate(anonymous);
        assert.equal(restoreCombination.mock.callCount(), before);

        const nonOwner = await restoreRequest("1", "history-test-collector");
        assert.equal(nonOwner.status, 403);
        assertPrivate(nonOwner);
        assert.equal(restoreCombination.mock.callCount(), before);

        const invalid = await restoreRequest("not-an-id");
        assert.equal(invalid.status, 400);
        assertPrivate(invalid);
        assert.equal(restoreCombination.mock.callCount(), before);

        const restored = await restoreRequest("76");
        assert.equal(restored.status, 200);
        assertPrivate(restored);
        assert.deepEqual(await restored.json(), []);
        assert.deepEqual(restoreCombination.mock.calls.at(-1)?.arguments, [76, ownerId]);
      });

      await t.test("separation preview and save include null AI ratings for unrated designs", async () => {
        separationDesigns = separationGroups.map(group => separationDesign(group.canonicalId));
        const previewResponse = await postSeparation("/designs/separation-preview", {
          sourceId: separationGroups[0]!.canonicalId,
          groups: separationGroups,
        });
        assert.equal(previewResponse.status, 200);
        assertPrivate(previewResponse);
        const previewBody = await previewResponse.json();
        assert.deepEqual(
          PreviewDesignSeparationResponse.parse(previewBody).designs.map(design => design.aiRatings),
          [null, null],
        );

        const saveResponse = await postSeparation("/designs/separate", {
          sourceId: separationGroups[0]!.canonicalId,
          groups: separationGroups,
          reviewToken: "test",
          confirmed: true,
        });
        assert.equal(saveResponse.status, 200);
        assertPrivate(saveResponse);
        assert.deepEqual(
          SeparateCatalogDesignResponse.parse(await saveResponse.json()).map(design => design.aiRatings),
          [null, null],
        );
      });

      await t.test("owners receive only the documented snapshot shape with no-store", async () => {
        const result = await page();
        assert.deepEqual(Object.keys(result).sort(), ["entries", "hasMore"]);
        assert.equal(result.entries.length, 25);
        assert.equal(result.hasMore, true);
        const newest = fixtures.at(-1)!;
        assert.deepEqual(result.entries[0], {
          ...newest, confirmedAt: newest.confirmedAt.toISOString(),
        });
        for (const entry of result.entries) {
          assert.deepEqual(Object.keys(entry).sort(),
            ["canonicalId", "confirmedAt", "confirmedBy", "id", "releases"]);
          assert.equal(entry.confirmedBy, ownerId);
          assert.equal(entry.confirmedAt, "2026-01-01T12:00:00.000Z");
          assert.equal(entry.releases.length, 2);
          assert.deepEqual(entry, {
            ...fixture(entry.id), confirmedAt: fixture(entry.id).confirmedAt.toISOString(),
          });
        }
        assert.equal(getUser.mock.calls.at(-1)?.arguments[0], ownerId);
      });

      await t.test("invalid cursors get 400 and no-store without querying history", async () => {
        for (const cursor of ["", "0", "-1", "1.5", "nope", "Infinity", "NaN"]) {
          const reads = select.mock.callCount();
          const response = await request(`?beforeId=${encodeURIComponent(cursor)}`);
          assert.equal(response.status, 400, `cursor ${JSON.stringify(cursor)}`);
          assertPrivate(response);
          assert.deepEqual(await response.json(), { error: "Invalid history cursor." });
          assert.equal(select.mock.callCount(), reads);
        }
        // Authorization must also run before cursor validation.
        assert.equal((await request("?beforeId=nope", null)).status, 401);
        assert.equal((await request("?beforeId=nope", "history-test-collector")).status, 403);
      });

      await t.test("three pages are newest-first, exclusive, repeatable, and complete", async () => {
        const first = await page();
        const secondCursor = first.entries.at(-1)!.id;
        const second = await page(`?beforeId=${secondCursor}`);
        assert.deepEqual(await page(`?beforeId=${secondCursor}`), second);
        const third = await page(`?beforeId=${second.entries.at(-1)!.id}`);
        assert.deepEqual([first, second, third].map(p => [p.entries.length, p.hasMore]),
          [[25, true], [25, true], [7, false]]);
        const ids = [first, second, third].flatMap(p => p.entries.map(e => e.id));
        assert.deepEqual(ids, fixtures.map(e => e.id).reverse());
        assert.equal(new Set(ids).size, fixtures.length);
        assert.deepEqual(await page(`?beforeId=${third.entries.at(-1)!.id}`),
          { entries: [], hasMore: false });
        // Valid cursors need not name an existing row.
        assert.deepEqual(await page("?beforeId=4"),
          { entries: [{ ...fixtures[0], confirmedAt: fixtures[0].confirmedAt.toISOString() }], hasMore: false });
      });

      await t.test("a new confirmation between pages cannot duplicate or lose older entries", async () => {
        const first = await page();
        const nextQuery = `?beforeId=${first.entries.at(-1)!.id}`;
        const expectedNext = await page(nextQuery);
        const newer = { ...fixture(999), confirmedAt: new Date("2026-01-02T12:00:00.000Z") };
        await tx.insert(catalogDesignHistoryTable).values(newer);
        const second = await page(nextQuery);
        assert.deepEqual(second, expectedNext);
        const third = await page(`?beforeId=${second.entries.at(-1)!.id}`);
        const ids = [first, second, third].flatMap(p => p.entries.map(e => e.id));
        assert.deepEqual(ids, fixtures.map(e => e.id).reverse());
        assert.equal(new Set(ids).size, fixtures.length);
        assert.equal(third.hasMore, false);
        const refreshed = await page();
        assert.deepEqual(refreshed.entries[0], {
          ...newer, confirmedAt: newer.confirmedAt.toISOString(),
        });
        assert.deepEqual(refreshed.entries.slice(1), first.entries.slice(0, 24));
      });

      await t.test("exactly 25 remaining entries and empty history are terminal pages", async () => {
        const exact = await page("?beforeId=78");
        assert.deepEqual(exact.entries.map(e => e.id), fixtures.slice(0, 25).map(e => e.id).reverse());
        assert.equal(exact.hasMore, false);
        await tx.delete(catalogDesignHistoryTable);
        assert.deepEqual(await page(), { entries: [], hasMore: false });
      });
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close(error => error ? reject(error) : resolve());
        server.closeAllConnections();
      });
      select.mock.restore();
    }
    throw rollback;
  }), error => error === rollback);
});

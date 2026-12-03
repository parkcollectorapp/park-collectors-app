import assert from "node:assert/strict";
import { once } from "node:events";
import { after, mock, test } from "node:test";
import { createServer } from "node:http";
import express from "express";

mock.module("@workspace/db", {
  namedExports: {
    pool: {
      query: async () => ({
        rows: [{
          id: "addition-1",
          category: "pins",
          name: "EPCOT Showcase Pin",
          year: 2026,
          resorts: ["Walt Disney World"],
          location: "EPCOT",
          release_date: null,
          reported_on: new Date("2026-01-01T00:00:00.000Z"),
          price: null,
          notes: "",
          image_url: "",
          image_credit: "",
          source_url: "https://example.com/pin",
          source_title: "Official source",
        }],
      }),
    },
  },
});

after(() => mock.restoreAll());

test("approved reference catalog additions can be read without signing in", async () => {
  const { default: routes } = await import("./publicReferenceCatalog");
  const app = express();
  app.use("/api", routes);
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address === "object");
  try {
    const response = await fetch(`http://127.0.0.1:${address.port}/api/collectors/reference-catalog/additions`);
    assert.equal(response.status, 200);
    const [addition] = await response.json() as Array<Record<string, unknown>>;
    assert.equal(addition.name, "EPCOT Showcase Pin");
    assert.equal(addition.location, "EPCOT");
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close(error => error ? reject(error) : resolve());
      server.closeAllConnections();
    });
  }
});

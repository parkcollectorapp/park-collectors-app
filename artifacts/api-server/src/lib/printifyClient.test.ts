import assert from "node:assert/strict";
import { test } from "node:test";
import { createPrintifyClient, type PrintifyShippingQuoteRequest } from "./printifyClient";

// Printify client wire-format tests. An injected fetch returns canned
// Printify responses, so these pin the REAL response shapes the client
// must parse — no network, no database, no Printify account.

const QUOTE: PrintifyShippingQuoteRequest = {
  line_items: [{ product_id: "6b381b2c0a58829a600f6b5e", variant_id: 110, quantity: 1 }],
  address_to: { country: "US", zip: "30055" },
};

function clientReturning(body: unknown, capture?: { url?: string; method?: string }) {
  return createPrintifyClient({
    token: "test-token",
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      if (capture) {
        capture.url = String(url);
        capture.method = init?.method;
      }
      return new Response(JSON.stringify(body), {
        status: 200, headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch,
  });
}

test("calculateShipping parses Printify's plain-integer method costs", async () => {
  // The live response shape, per Printify's API documentation and the
  // SDKs built against it: one entry per delivery method keyed by name,
  // the value a BARE total in cents — { "standard": 539, ... }. The
  // Jan 1, 2027 production seed failure ("one=null two=null") came from
  // this client expecting { total_shipping } objects instead and
  // silently dropping every rate the endpoint returned.
  const client = clientReturning({ standard: 539, priority: 1299, printify_express: 2499, economy: 399 });
  const methods = await client.calculateShipping("30328968", QUOTE);
  assert.deepEqual(methods.find(method => method.id === 1), { id: 1, total_shipping: 539 });
  assert.deepEqual(methods.find(method => method.id === 2), { id: 2, total_shipping: 1299 });
  assert.deepEqual(methods.find(method => method.id === 3), { id: 3, total_shipping: 2499 });
  assert.deepEqual(methods.find(method => method.id === 4), { id: 4, total_shipping: 399 });
});

test("calculateShipping still accepts the object form, and an empty answer stays empty", async () => {
  const objectForm = clientReturning({ standard: { total_shipping: 539 } });
  assert.deepEqual(await objectForm.calculateShipping("30328968", QUOTE),
    [{ id: 1, total_shipping: 539 }]);
  // No methods at all must surface as an empty list (the seed then falls
  // back to the catalog profiles), never as a fabricated rate.
  const empty = clientReturning({});
  assert.deepEqual(await empty.calculateShipping("30328968", QUOTE), []);
});

test("getProviderShipping reads the catalog provider shipping document", async () => {
  const capture: { url?: string; method?: string } = {};
  const doc = {
    handling_time: { value: 3, unit: "day" },
    profiles: [{
      variant_ids: [110], countries: ["US"],
      first_item: { cost: 475, currency: "USD" },
      additional_items: { cost: 240, currency: "USD" },
    }],
  };
  const client = clientReturning(doc, capture);
  const result = await client.getProviderShipping(12, 99);
  assert.equal(capture.url,
    "https://api.printify.com/v1/catalog/blueprints/12/print_providers/99/shipping.json");
  assert.equal(capture.method, "GET");
  assert.deepEqual(result, doc);
});

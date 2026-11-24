import assert from "node:assert/strict";
import test from "node:test";
import { parseBraveCatalogResults } from "./braveCatalogSearch";

test("web result parsing accepts only unique HTTPS source links", () => {
  const results = parseBraveCatalogResults({
    web: { results: [
      { title: "Park item", url: "https://example.com/item", description: "  Sold at the park. " },
      { title: "Duplicate", url: "https://example.com/item", description: "Duplicate result." },
      { title: "Unsafe", url: "http://example.com/item", description: "Not secure." },
      { title: "Bad URL", url: "javascript:alert(1)", description: "Invalid." },
      { title: "Another item", url: "https://example.org/item", description: "Available at a resort." },
    ] },
  });
  assert.deepEqual(results, [
    { title: "Park item", url: "https://example.com/item", snippet: "Sold at the park." },
    { title: "Another item", url: "https://example.org/item", snippet: "Available at a resort." },
  ]);
});

test("web result parsing returns an empty list for malformed search payloads", () => {
  assert.deepEqual(parseBraveCatalogResults({}), []);
  assert.deepEqual(parseBraveCatalogResults({ web: { results: "not an array" } }), []);
});

import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RareFact } from "./RareFact";

test("unknown rare fact renders no row, including bucket 1's null value", () => {
  for (const fact of [null, undefined, ""])
    assert.equal(renderToStaticMarkup(createElement(RareFact, { fact })), "");
});

test("rare fact uses its label and escapes text rather than rendering HTML", () => {
  const html = renderToStaticMarkup(createElement(RareFact, { fact: "Text & <script>" }));
  assert.match(html, /<section class="rare-fact-panel" aria-label="Rare fact">/);
  assert.match(html, /<h2 class="story">Rare fact<\/h2>/);
  assert.match(html, /<p>Text &amp; &lt;script&gt;<\/p>/);
  assert.equal(html.includes("<script>"), false);
});

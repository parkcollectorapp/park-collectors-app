import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { OriginalPrice } from "./OriginalPrice";

test("unknown original price renders no row, including bucket 1's null value", () => {
  for (const price of [null, undefined, ""])
    assert.equal(renderToStaticMarkup(createElement(OriginalPrice, { price })), "");
});

test("original price preserves tax notation and foreign currencies verbatim", () => {
  for (const price of ["$25.00 + Tax", "¥2,500", "€25.00"])
    assert.equal(renderToStaticMarkup(createElement(OriginalPrice, { price })),
      `<p class="detail-year"><strong>Original price</strong>: ${price}</p>`);
});

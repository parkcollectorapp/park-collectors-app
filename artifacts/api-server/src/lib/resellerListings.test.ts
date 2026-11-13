import assert from "node:assert/strict";
import { test, after } from "node:test";
import { pool } from "@workspace/db";
import { validateResellerItem } from "./resellerListings";
import { CreateListingBody, EditListingBody } from "@workspace/api-zod";

after(() => pool.end());

test("bucket listings remain available to ordinary collectors and permit repeated listings", () => {
  const input = {
    bucketId: "2", photoSource: "upload",
    photoIds: ["77ea313b-86f2-4ca7-867b-fcd2d906c007"],
  };
  assert.deepEqual(validateResellerItem(input, "Collector"), { productCategory: "bucket", itemTitle: null, referenceItemId: null });
  assert.deepEqual(validateResellerItem(input, "Disney Shopper"), validateResellerItem(input, "Collector"));
  assert.throws(() => validateResellerItem({ ...input, photoSource: "catalog", photoIds: [] }, "Collector"), /photo/);
});

test("all five non-bucket categories allow collectors and require a title and seller photos", () => {
  for (const productCategory of ["sipper", "pin", "loungefly", "medallion", "ears"]) {
    const input = { bucketId: "", productCategory, itemTitle: " Example item ", photoSource: "upload", photoIds: ["77ea313b-86f2-4ca7-867b-fcd2d906c007"] };
    assert.equal(validateResellerItem(input, "Disney Shopper").itemTitle, "Example item");
    assert.deepEqual(validateResellerItem(input, "Collector"), validateResellerItem(input, "Disney Shopper"));
    assert.throws(() => validateResellerItem({ ...input, itemTitle: "" }, "Disney Shopper"), /title/);
    assert.throws(() => validateResellerItem({ ...input, photoSource: "catalog" }, "Disney Shopper"), /photo/);
    const payload = { ...input, type: "sale", price: 25, condition: "New", notes: "", photoIds: ["77ea313b-86f2-4ca7-867b-fcd2d906c007"] };
    assert.equal(CreateListingBody.safeParse(payload).success, true);
    assert.equal(EditListingBody.safeParse(payload).success, true);
  }
});

test("unknown categories and missing bucket links are rejected", () => {
  assert.throws(() => validateResellerItem({ bucketId: "", productCategory: "other" }, "Disney Shopper"), /category/);
  assert.throws(() => validateResellerItem({ bucketId: "" }, "Disney Shopper"), /catalog/);
});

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

test("all non-bucket categories allow collectors and require a title and seller photos", () => {
  for (const productCategory of ["sipper", "pin", "loungefly", "medallion", "ears", "ice-cream-bucket"]) {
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

test("unknown categories and uncataloged buckets without titles are rejected", () => {
  assert.throws(() => validateResellerItem({ bucketId: "", productCategory: "other" }, "Disney Shopper"), /category/);
  assert.throws(() => validateResellerItem({ bucketId: "", photoSource: "upload", photoIds: ["77ea313b-86f2-4ca7-867b-fcd2d906c007"] }, "Disney Shopper"), /title/);
  assert.deepEqual(validateResellerItem({
    bucketId: "", itemTitle: " Other-park popcorn bucket ", photoSource: "upload",
    photoIds: ["77ea313b-86f2-4ca7-867b-fcd2d906c007"],
  }, "Disney Shopper"), { productCategory: "bucket", itemTitle: "Other-park popcorn bucket", referenceItemId: null });
  const customBucketPayload = {
    bucketId: "", itemTitle: "Other-park popcorn bucket", photoSource: "upload",
    photoIds: ["77ea313b-86f2-4ca7-867b-fcd2d906c007"], type: "sale",
    price: 25, condition: "New", notes: "",
  };
  assert.equal(CreateListingBody.safeParse(customBucketPayload).success, true);
  assert.equal(EditListingBody.safeParse(customBucketPayload).success, true);
});

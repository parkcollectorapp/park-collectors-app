import assert from "node:assert/strict";
import { test } from "node:test";
import { correctedOwnerListingPrice } from "./ownerListingPriceCorrections";

test("owner price corrections match only the two known previous listing prices", () => {
  assert.equal(correctedOwnerListingPrice("368", "45.00"), "70.00");
  assert.equal(correctedOwnerListingPrice("367", "50.00"), "75.00");
  assert.equal(correctedOwnerListingPrice("368", "46.00"), null);
  assert.equal(correctedOwnerListingPrice("367", "65.00"), null);
  assert.equal(correctedOwnerListingPrice("310", "60.00"), null);
});

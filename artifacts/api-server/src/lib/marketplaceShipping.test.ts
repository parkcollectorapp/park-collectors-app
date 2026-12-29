import assert from "node:assert/strict";
import { test } from "node:test";
import { calculateShipping, verifyShippingQuote, validateDeliveryAddress, estimateShipping, assertShippingPaymentMode } from "./marketplaceShipping";
import { SHIPPING_CONFIG } from "./shippingConfig";
import { saleAmounts } from "./marketplacePolicy";

const listing = { id: 1, bucket_id: "1", price: "60.00", seller_zip: "30301", package_weight_oz: null };
const address = { name: "Fixture", line1: "1 Test St", city: "Beverly Hills", state: "CA", postalCode: "90210", country: "US" };
test("EasyPost test rates cannot charge a live Stripe payment", () => {
  assert.throws(() => assertShippingPaymentMode({ testRate: true }, false), /production EasyPost key/);
  assert.doesNotThrow(() => assertShippingPaymentMode({ testRate: true }, true));
  assert.doesNotThrow(() => assertShippingPaymentMode({ testRate: false }, false));
});
test("missing key produces explicit weight/distance estimate and $60 worked example", async () => {
  const response = await calculateShipping(listing, "buyer", "90210", "US", { apiKey: "" });
  assert.equal(response.estimated, true);
  assert.match(response.label, /Estimated/);
  assert.equal(response.shippingCents, 3295);
  assert.equal(response.grossCents, 9295);
  const stored = verifyShippingQuote(response.quoteToken, listing, "buyer");
  assert.deepEqual(stored.parcel, SHIPPING_CONFIG.defaultParcel);
  assert.equal(validateDeliveryAddress(address, stored).address.postal_code, "90210");
  assert.deepEqual(saleAmounts(60, response.shippingCents/100), {
    itemCents: 6000, shippingCents: 3295, grossCents: 9295, platformFeeCents: 500,
    processingFeeCents: 308, feeCents: 808, netCents: 8487,
  });
  const near = estimateShipping("30301", "30302", SHIPPING_CONFIG.defaultParcel);
  assert.ok(near.shippingCents < response.shippingCents);
  assert.ok(estimateShipping("30301","90210",{ ...SHIPPING_CONFIG.defaultParcel, weightOz: 500 }).shippingCents > response.shippingCents);
});
test("quotes reject tampering, other buyers, changed listing, expired quote and changed delivery ZIP", async () => {
  const { quoteToken } = await calculateShipping(listing, "buyer", "90210", "US", { apiKey: "" });
  assert.throws(() => verifyShippingQuote(quoteToken+"x", listing, "buyer"), /expired|changed/);
  assert.throws(() => verifyShippingQuote(quoteToken, listing, "other"), /expired|changed/);
  assert.throws(() => verifyShippingQuote(quoteToken, { ...listing, price: "61" }, "buyer"), /expired|changed/);
  const expired = await calculateShipping(listing, "buyer", "90210", "US", { apiKey: "", now: 0 });
  assert.throws(() => verifyShippingQuote(expired.quoteToken, listing, "buyer"), /expired/);
  assert.throws(() => validateDeliveryAddress({ ...address, postalCode: "10001" }, verifyShippingQuote(quoteToken, listing, "buyer")), /match/);
  await assert.rejects(calculateShipping({ ...listing, seller_zip: null }, "buyer", "90210"), /seller/);
  await assert.rejects(calculateShipping(listing, "buyer", "BADZIP"), /valid US/);
  // Without a live carrier key, international destinations cannot fall back
  // to the US ZIP-distance estimator.
  await assert.rejects(calculateShipping(listing, "buyer", "M4B 1B3", "CA", { apiKey: "" }), /live carrier rate/);
  await assert.rejects(calculateShipping(listing, "buyer", "!!!", "CA", { apiKey: "" }), /valid postal code/);
  await assert.rejects(calculateShipping(listing, "buyer", "M4B 1B3", "Canada", { apiKey: "" }), /country code/);
});
test("international quote rates the destination country and binds the address to it", async () => {
  const result = await calculateShipping(listing, "buyer", "m4b 1b3", "ca", {
    apiKey: "fixture_not_a_real_key",
    fetch: (async (url, init) => {
      assert.equal(url, "https://api.easypost.com/beta/rates");
      const body = JSON.parse(String(init?.body));
      assert.equal(body.shipment.from_address.country, "US");
      assert.equal(body.shipment.to_address.country, "CA");
      assert.equal(body.shipment.to_address.zip, "M4B 1B3");
      return new Response(JSON.stringify({ rates: [
        { rate: "24.10", currency: "USD", carrier: "Fixture", service: "International" },
      ] }));
    }) as typeof fetch,
  });
  assert.equal(result.shippingCents, 2410); assert.equal(result.estimated, false);
  const stored = verifyShippingQuote(result.quoteToken, listing, "buyer");
  assert.equal(stored.country, "CA"); assert.equal(stored.postalCode, "M4B 1B3");
  const validated = validateDeliveryAddress(
    { name: "Fixture", line1: "1 Test St", city: "Toronto", state: "Ontario", postalCode: "M4B 1B3", country: "CA" }, stored);
  assert.equal(validated.address.country, "CA");
  assert.equal(validated.address.state, "Ontario");
  assert.equal(validated.address.postal_code, "M4B 1B3");
  assert.throws(() => validateDeliveryAddress(
    { name: "Fixture", line1: "1 Test St", city: "Toronto", state: "Ontario", postalCode: "M4B 1B3", country: "US" }, stored), /country must match/);
  assert.throws(() => validateDeliveryAddress(
    { name: "Fixture", line1: "1 Test St", city: "Toronto", state: "Ontario", postalCode: "K1A 0B1", country: "CA" }, stored), /postal code must match/);
});
test("EasyPost uses postal addresses and configured parcel, selects cheapest USD; errors never silently estimate", async () => {
  const result = await calculateShipping({ ...listing, package_weight_oz: 96 }, "buyer", "90210", "US", {
    apiKey: "fixture_not_a_real_key",
    fetch: (async (url, init) => {
      assert.equal(url, "https://api.easypost.com/beta/rates");
      const body = JSON.parse(String(init?.body));
      assert.equal(body.shipment.from_address.zip, "30301"); assert.equal(body.shipment.to_address.zip, "90210");
      assert.equal(body.shipment.parcel.weight, 96); assert.equal(body.shipment.parcel.length, 14);
      return new Response(JSON.stringify({ rates: [
        { rate:"30", currency:"USD", carrier:"Fixture", service:"Express" },
        { rate:"12.50", currency:"USD", carrier:"Fixture", service:"Ground", mode:"test" },
        { rate:"1", currency:"EUR", carrier:"Fixture", service:"Foreign" },
      ] }));
    }) as typeof fetch,
  });
  assert.equal(result.shippingCents, 1250); assert.equal(result.estimated, false); assert.equal(result.testRate, true);
  assert.equal(result.label, "EasyPost test rate · Fixture Ground");
  await assert.rejects(calculateShipping(listing, "buyer", "90210", "US", {
    apiKey:"fixture", fetch:(async () => new Response("", { status:401 })) as typeof fetch,
  }), /HTTP 401/);
  await assert.rejects(calculateShipping(listing, "buyer", "90210", "US", {
    apiKey:"fixture", fetch:(async () => new Response('{"rates":[]}')) as typeof fetch,
  }), /no available/);
});

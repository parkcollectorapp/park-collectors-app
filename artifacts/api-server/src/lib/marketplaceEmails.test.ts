import assert from "node:assert/strict";
import { after, test } from "node:test";
import { pool } from "@workspace/db";
import { buildMarketplaceEmail, buildOwnerMarketplacePurchaseEmail, type MarketplaceEmailOrder } from "./marketplaceEmailContent";
import { processMarketplaceEmailQueue } from "./marketplaceEmails";

after(async () => { await pool.end(); });
const order: MarketplaceEmailOrder = {
  id: "fixture-order", bucket_name: 'Fixture <Bucket> & "Ears"',
  item_cents: 6000, shipping_cents: 1500, gross_cents: 7500, net_cents: 6746,
  ship_by: "2026-01-06T12:00:00Z",
  carrier: "USPS", tracking_number: "FIXTURE-TRACKING", is_catalog_bucket: true,
};

test("transactional buyer and seller emails contain accurate totals, tracking and safe content", () => {
  const buyer = buildMarketplaceEmail(order, "paid", "buyer", "Test Buyer");
  assert.match(buyer.subject, /Purchase confirmed/);
  assert.match(buyer.text, /Hi Test,/);
  assert.match(buyer.text, /Item price: \$60\.00\nShipping: \$15\.00\nBuyer total: \$75\.00/);
  assert.doesNotMatch(buyer.text, /seller payout|67\.46/);
  assert.match(buyer.text, /https:\/\/buckets\.herewegovacations\.com\/orders\?order=fixture-order/);
  assert.doesNotMatch(buyer.html, /<Bucket>/);
  assert.match(buyer.html, /&lt;Bucket&gt;/);
  const seller = buildMarketplaceEmail(order, "paid", "seller", "Test Seller");
  assert.match(seller.subject, /You made a sale!/);
  assert.match(seller.text, /Expected seller payout after fees: \$67\.46/);
  assert.match(seller.text, /buy the cheapest available shipping label automatically/);
  assert.match(seller.text, /mark the order shipped after you hand the package to the carrier/);
  assert.match(seller.text, /does not automatically cancel or refund/);
  assert.doesNotMatch(seller.text, /will be canceled and the buyer fully refunded/);
  const shipped = buildMarketplaceEmail(order, "shipped", "buyer", "Buyer");
  assert.match(shipped.text, /USPS[\s\S]*FIXTURE-TRACKING/);
  assert.match(shipped.text, /Item received/);
  assert.match(buildMarketplaceEmail(order, "delivered", "buyer", "Buyer").text, /added to your collection/);
  assert.doesNotMatch(buildMarketplaceEmail({ ...order, is_catalog_bucket: false }, "delivered", "buyer", "Buyer").text, /added to your collection/);
  assert.match(buildMarketplaceEmail(order, "delivered", "seller", "Seller").text, /does not confirm that a payout has succeeded/);
});

test("owner purchase email includes verified totals without exposing buyer or seller contact details", () => {
  const message = buildOwnerMarketplacePurchaseEmail({
    ...order,
    buyer_name: "Fixture Buyer",
    seller_name: "Fixture Seller",
  });
  assert.match(message.subject, /New Marketplace purchase/);
  assert.match(message.text, /payment has been verified/i);
  assert.match(message.text, /Buyer: Fixture Buyer/);
  assert.match(message.text, /Seller: Fixture Seller/);
  assert.match(message.text, /Item price: \$60\.00\nShipping: \$15\.00\nBuyer total: \$75\.00/);
  assert.match(message.text, /funds release when the buyer accepts delivery, or automatically 24 hours/);
  assert.match(message.text, /https:\/\/buckets\.herewegovacations\.com\/admin/);
  assert.doesNotMatch(message.text, /fixture-buyer@|fixture-seller@/);
  assert.doesNotMatch(message.html, /<Bucket>/);
});

test("delivery invitations ask for inspection, problem escalation and optional feedback without claiming payout", () => {
  const message=buildMarketplaceEmail(order,"delivery_review","buyer","Buyer");
  assert.match(message.text,/carrier reports delivery/);
  assert.match(message.text,/description, packaging, damages and any missing items/);
  assert.match(message.text,/contact the seller, report a problem to an admin/);
  assert.match(message.text,/Delivered and accepted/);
  assert.match(message.text,/optional seller review/);
  assert.match(message.text,/automatically release 24 hours after delivery is recorded/);
  assert.match(message.text,/tracking alone does not start the timer/);
  assert.doesNotMatch(message.text,/added to your collection/);
  assert.match(buildMarketplaceEmail(order,"issue_reported","buyer","Buyer").text,/Unreleased seller funds are on hold/);
  assert.match(buildMarketplaceEmail(order,"issue_resolved","buyer","Buyer").text,/does not itself transfer funds/);
});

test("reassignment email keeps guest access secure and explains the updated fulfillment assignment", () => {
  const buyer = buildMarketplaceEmail({ ...order, guest_access_url: "https://buckets.herewegovacations.com/guest-order?token=fixture" },
    "reassigned", "buyer", "Brenda Torres");
  assert.match(buyer.subject, /Order assignment updated/);
  assert.match(buyer.text, /payment remains recorded and the order is still active/);
  assert.match(buyer.text, /guest-order\?token=fixture/);
  const seller = buildMarketplaceEmail(order, "reassigned", "seller", "Mitch White");
  assert.match(seller.text, /assigned this paid order to you/);
  assert.match(seller.text, /ship-by target/);
});

test("durable queue retries with identical content and keys, skips locks and stops uncertain late retries", async () => {
  const client = await pool.connect();
  const message = buildMarketplaceEmail(order, "paid", "buyer", "Fixture Buyer");
  try {
    await client.query("CREATE TEMP TABLE marketplace_email_deliveries (LIKE public.marketplace_email_deliveries INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)");
    await client.query("SET search_path TO pg_temp,public");
    const insert = (id: string) => client.query(`INSERT INTO marketplace_email_deliveries
      (id,order_id,member_id,event,recipient_role,email,message) VALUES ($1,'fixture','fixture','paid','buyer','fixture@example.invalid',$2)`,
    [id, JSON.stringify(message)]);
    await insert("retry-fixture");
    const calls: { key: string; message: unknown }[] = [];
    const fail = async (_email: string, msg: unknown, key: string): Promise<string> => {
      calls.push({ key, message: msg });
      throw new Error("Simulated timeout; sensitive provider response omitted");
    };
    await processMarketplaceEmailQueue(client, fail);
    const retry = (await client.query("SELECT * FROM marketplace_email_deliveries WHERE id='retry-fixture'")).rows[0];
    assert.equal(retry.status, "retry");
    assert.equal(retry.attempts, 1);
    assert.equal(retry.last_error, "Marketplace email delivery could not be confirmed.");
    assert.ok(retry.next_attempt_at > retry.first_attempt_at);
    const sent: string[] = [];
    const send = async (_email: string, msg: unknown, key: string) => {
      calls.push({ key, message: msg });
      sent.push(key);
      return `provider-${key}`;
    };
    await processMarketplaceEmailQueue(client, send);
    assert.equal(sent.length, 0, "retry backoff is enforced");
    await client.query("UPDATE marketplace_email_deliveries SET next_attempt_at=now() WHERE id='retry-fixture'");
    await processMarketplaceEmailQueue(client, send);
    assert.deepEqual(calls[0], calls[1], "provider idempotency key and payload are stable");
    await processMarketplaceEmailQueue(client, send);
    assert.deepEqual(sent, ["retry-fixture"], "sent messages are not resent");
    const success = (await client.query("SELECT * FROM marketplace_email_deliveries WHERE id='retry-fixture'")).rows[0];
    assert.equal(success.status, "sent");
    assert.equal(success.provider_id, "provider-retry-fixture");

    await insert("stale-fixture");
    await client.query("UPDATE marketplace_email_deliveries SET status='sending',locked_at=now(),first_attempt_at=now() WHERE id='stale-fixture'");
    await processMarketplaceEmailQueue(client, send);
    assert.equal(sent.length, 1, "an actively sending delivery is not claimed again");
    await client.query("UPDATE marketplace_email_deliveries SET locked_at=now()-interval '10 minutes' WHERE id='stale-fixture'");
    await processMarketplaceEmailQueue(client, send);
    assert.deepEqual(sent, ["retry-fixture", "stale-fixture"]);

    await insert("expired-fixture");
    await client.query("UPDATE marketplace_email_deliveries SET first_attempt_at=now()-interval '25 hours' WHERE id='expired-fixture'");
    await processMarketplaceEmailQueue(client, send);
    assert.equal((await client.query("SELECT status FROM marketplace_email_deliveries WHERE id='expired-fixture'")).rows[0].status, "failed");
    assert.equal(sent.length, 2, "uncertain deliveries cannot resend beyond provider deduplication window");
  } finally {
    await client.query("DROP TABLE IF EXISTS pg_temp.marketplace_email_deliveries");
    await client.query("RESET search_path");
    client.release();
  }
});

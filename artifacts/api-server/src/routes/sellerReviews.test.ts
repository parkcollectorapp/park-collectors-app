import assert from "node:assert/strict";
import { once } from "node:events";
import { after, mock, test } from "node:test";
import { createServer } from "node:http";
import express, { type Request } from "express";
import * as actualDb from "@workspace/db";
import { GetMarketplaceOrdersResponse, SubmitSellerReviewResponse, GetSellerReviewsResponse } from "@workspace/api-zod";

const realPool = actualDb.pool;
let client: actualDb.PoolClient;
mock.module("@workspace/db", { namedExports: { ...actualDb, pool: {
  query: (text: string, values?: unknown[]) => client.query(text, values),
} } });
mock.module(new URL("../lib/collectorAccess.ts", import.meta.url).href, { namedExports: {
  currentUserId: (req: Request) => req.get("x-test-user") ?? null,
  isAdminEmail: (email: string) => email === "owner@example.invalid",
} });
mock.module(new URL("../lib/collectorProfileAccess.ts", import.meta.url).href, { namedExports: {
  hasCompletedCollectorProfile: async () => true,
} });
mock.module(new URL("../stripeClient.ts", import.meta.url).href, { namedExports: {
  stripeReady: () => false,
  getStripeClient: () => { throw new Error("Seller reviews must never call Stripe."); },
} });
after(async () => { mock.restoreAll(); await realPool.end(); });

test("verified-delivery feedback: buyer only, one per purchase, validated, persisted, paginated and independent of payouts", async () => {
  client = await realPool.connect();
  let server: ReturnType<typeof createServer> | undefined;
  const id = (n: number) => `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  try {
    await client.query("BEGIN");
    await client.query(`CREATE TEMP TABLE collector_profiles(
      id text PRIMARY KEY,name text NOT NULL,email text,group_confirmed boolean DEFAULT true) ON COMMIT DROP`);
    await client.query("CREATE TEMP TABLE marketplace_orders(LIKE public.marketplace_orders INCLUDING ALL) ON COMMIT DROP");
    await client.query("CREATE TEMP TABLE cancellation_fee_allocations(LIKE public.cancellation_fee_allocations INCLUDING ALL) ON COMMIT DROP");
    await client.query("CREATE TEMP TABLE seller_reviews(LIKE public.seller_reviews INCLUDING ALL) ON COMMIT DROP");
      await client.query("CREATE TEMP TABLE order_delivery_issues(LIKE public.order_delivery_issues INCLUDING ALL) ON COMMIT DROP");
    await client.query("SET LOCAL search_path TO pg_temp");
    await client.query(`INSERT INTO collector_profiles(id,name,email)
      SELECT x,initcap(x),x||'@example.invalid' FROM unnest(ARRAY['buyer','seller','other','owner','lapsed']) x`);
    const order = async (n: number, state: string, paid = true, delivered = true, buyer: string | null = "buyer") =>
      client.query(`INSERT INTO marketplace_orders(id,buyer_id,seller_id,bucket_id,bucket_name,seller_account_id,
        item_cents,shipping_cents,gross_cents,fee_cents,net_cents,state,paid_at,delivered_at,charge_id,released_at)
        VALUES($1,$5,'seller','fixture','Fixture item','acct_fixture',2500,500,3000,620,2380,$2,
        CASE WHEN $3 THEN now() END,CASE WHEN $4 THEN now() END,
        CASE WHEN $3 THEN 'ch_fixture_'||$1 END,CASE WHEN $2='released' THEN now() END)`,
      [id(n), state, paid, delivered, buyer]);
    await order(1, "delivered"); // Payout has not been released: feedback must still work.
    const { default: routes } = await import("./marketplace");
    const app = express(); app.use(express.json()); app.use("/api", routes);
    server = createServer(app); server.listen(0, "127.0.0.1"); await once(server, "listening");
    const address = server.address(); assert.ok(address && typeof address === "object");
    const base = `http://127.0.0.1:${address.port}/api/collectors/marketplace`;
    const request = (user: string | undefined, path: string, data?: unknown) => fetch(`${base}${path}`, {
      method: data === undefined ? "GET" : "POST",
      headers: { ...(user ? { "x-test-user": user } : {}), "Content-Type": "application/json" },
      ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
    });
    const review = (user: string | undefined, n: number, data: unknown = { rating: 5 }) => request(user, `/orders/${id(n)}/review`, data);
    assert.equal((await review(undefined, 1)).status, 401);
    assert.equal((await request(undefined, "/sellers/seller/reviews")).status, 401);
    assert.equal((await review("missing", 1)).status, 403);
    assert.notEqual((await review("lapsed", 1)).status, 402);
    assert.notEqual((await request("lapsed", "/sellers/seller/reviews")).status, 402);
    for (const user of ["seller", "other", "owner"]) assert.equal((await review(user, 1)).status, 404);
    assert.equal((await review("buyer", 999)).status, 404);
    for (const rating of [0, 6, 1.5, null]) assert.equal((await review("buyer", 1, { rating })).status, 400);
    assert.equal((await review("buyer", 1, { rating: 5, comment: "x".repeat(2001) })).status, 400);

    const before = GetMarketplaceOrdersResponse.parse(await (await request("buyer", "/orders")).json());
    assert.equal(before[0].canReview, true);
    assert.equal(GetMarketplaceOrdersResponse.parse(await (await request("seller", "/orders")).json())[0].canReview, false);
    const comment = "<script>alert('text only')</script>" + "x".repeat(1900);
    const saved = await review("buyer", 1, { rating: 5, comment, sellerId: "other", buyerId: "other" });
    assert.equal(saved.status, 201);
    assert.equal(saved.headers.get("cache-control"), "private, no-store");
    const savedBody = SubmitSellerReviewResponse.parse(await saved.json());
    assert.equal(savedBody.rating, 5); assert.equal(savedBody.comment, comment); assert.equal(savedBody.reviewerName, "Buyer");
    assert.equal(savedBody.isAutomatic, false);
    assert.equal("buyerId" in savedBody, false); assert.equal("orderId" in savedBody, false);
    const afterOrder = GetMarketplaceOrdersResponse.parse(await (await request("buyer", "/orders")).json())[0];
    assert.equal(afterOrder.canReview, false); assert.equal(afterOrder.review?.id, savedBody.id);
    assert.equal(afterOrder.state, "delivered"); assert.equal(afterOrder.transferId, null);
    assert.equal((await review("buyer", 1, { rating: 1 })).status, 409);
    assert.deepEqual((await client.query("SELECT buyer_id,seller_id,rating FROM seller_reviews")).rows,
      [{ buyer_id: "buyer", seller_id: "seller", rating: 5 }]);
    for (const [n, state] of [[2, "listed"], [3, "paid"], [4, "shipped"], [5, "canceled"], [6, "refunded"]] as const) {
      await order(n, state, true, false);
      assert.equal((await review("buyer", n)).status, 409);
    }
    await order(7, "delivered", false, true);
    assert.equal((await review("buyer", 7)).status, 409);
    await order(8, "delivered", true, true, "seller");
    assert.equal((await review("seller", 8)).status, 409);
    await order(9, "released");
    const simultaneous = await Promise.all([review("buyer", 9, { rating: 2 }), review("buyer", 9, { rating: 2 })]);
    assert.deepEqual(simultaneous.map(r => r.status).sort(), [201, 409]);
    // A refund after real delivery must not let a seller erase legitimate feedback.
    await client.query("UPDATE marketplace_orders SET state='refunded',refund_id='re_fixture',refunded_at=now() WHERE id=$1", [id(9)]);
    await order(10, "refunded");
    assert.equal((await review("buyer", 10, { rating: 4 })).status, 201);
    let summary = GetSellerReviewsResponse.parse(await (await request("other", "/sellers/seller/reviews")).json());
    assert.equal(summary.reviewCount, 3); assert.equal(summary.averageRating, 3.7);
    assert.equal(JSON.stringify(summary).includes("@example.invalid"), false);
    assert.equal(JSON.stringify(summary).includes("grossCents"), false);
    assert.equal(summary.reviews.some((r: { rating: number }) => r.rating === 2), true);
    for (let n = 11; n <= 35; n++) {
      await order(n, "released");
      assert.equal((await review("buyer", n, { rating: 3 })).status, 201);
    }
    summary = GetSellerReviewsResponse.parse(await (await request("other", "/sellers/seller/reviews?page=1")).json());
    assert.equal(summary.reviewCount, 28); assert.equal(summary.averageRating, 3.1);
    assert.equal(summary.reviews.length, 20); assert.equal(summary.hasMore, true);
    const pageTwo = GetSellerReviewsResponse.parse(await (await request("other", "/sellers/seller/reviews?page=2")).json());
    assert.equal(pageTwo.reviews.length, 8); assert.equal(pageTwo.hasMore, false);
    assert.equal(new Set([...summary.reviews, ...pageTwo.reviews].map(r => r.id)).size, 28);
    await order(36, "released", true, true, null);
    await client.query("UPDATE marketplace_orders SET delivered_at=now()-interval '25 hours' WHERE id=$1", [id(36)]);
    const { createAutomaticSellerReview } = await import("../lib/sellerReviews");
    assert.equal(await createAutomaticSellerReview(client, id(36)), true);
    assert.equal(await createAutomaticSellerReview(client, id(36)), false, "the unique order review prevents duplicate automatic feedback");
    const afterAutomatic = GetSellerReviewsResponse.parse(await (await request("other", "/sellers/seller/reviews?page=1")).json());
    const autoPageTwo = GetSellerReviewsResponse.parse(await (await request("other", "/sellers/seller/reviews?page=2")).json());
    const auto = [...afterAutomatic.reviews, ...autoPageTwo.reviews].find(r => r.isAutomatic);
    assert.equal(afterAutomatic.reviewCount, 29);
    assert.equal(afterAutomatic.averageRating, 3.1);
    assert.deepEqual(auto && { rating: auto.rating, comment: auto.comment, reviewerName: auto.reviewerName, isAutomatic: auto.isAutomatic },
      { rating: 5, comment: "", reviewerName: "Automatic feedback", isAutomatic: true });
    for (const page of ["0", "-1", "1.5", "100001", "bad"]) assert.equal((await request("other", `/sellers/seller/reviews?page=${page}`)).status, 400);
    const empty = await (await request("other", "/sellers/other/reviews")).json();
    assert.deepEqual(empty, { averageRating: null, reviewCount: 0, reviews: [], page: 1, hasMore: false });
    await client.query("SAVEPOINT bad_rating");
    await assert.rejects(client.query("UPDATE seller_reviews SET rating=6"), /seller_reviews_rating_check/);
    await client.query("ROLLBACK TO SAVEPOINT bad_rating");
  } finally {
    if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
    await client.query("ROLLBACK");
    client.release();
  }
});

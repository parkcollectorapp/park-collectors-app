import assert from "node:assert/strict";
import { after, test } from "node:test";
import { pool } from "@workspace/db";
import { resellerRankings } from "./resellerRankings";

after(async () => { await pool.end(); });

test("reseller rankings count completed items, preserve sets, exclude refunds and protect private data", async () => {
  const sql = await pool.connect();
  try {
    await sql.query("BEGIN");
    await sql.query(`CREATE TEMP TABLE collector_profiles(
      id text PRIMARY KEY,name text,member_type text,group_confirmed boolean,
      email text DEFAULT 'private@example.invalid',share_collection boolean DEFAULT false) ON COMMIT DROP`);
    await sql.query("CREATE TEMP TABLE listings(id integer PRIMARY KEY,item_count integer) ON COMMIT DROP");
    await sql.query(`CREATE TEMP TABLE marketplace_orders(
      id text PRIMARY KEY,seller_id text,buyer_id text DEFAULT 'buyer',listing_id integer,state text,
      quantity integer DEFAULT 1,paid_at timestamptz DEFAULT now(),delivered_at timestamptz DEFAULT now(),
      released_at timestamptz DEFAULT now(),refund_id text,refunded_at timestamptz) ON COMMIT DROP`);
    await sql.query("SET LOCAL search_path TO pg_temp");
    await sql.query(`INSERT INTO collector_profiles(id,name,member_type,group_confirmed) VALUES
      ('a','Alice','reseller',true),('b','Ben','reseller',true),('c','Cara','reseller',true),
      ('zero','New reseller','reseller',true),('collector','Collector','collector',true),
      ('unconfirmed','Unconfirmed','reseller',false)`);
    await sql.query("INSERT INTO listings VALUES (1,4),(2,3),(3,99)");
    await sql.query(`INSERT INTO marketplace_orders(id,seller_id,listing_id,state,quantity) VALUES
      ('set-snapshot','a',3,'released',4),('single','a',null,'released',1),
      ('legacy-set','b',2,'released',1),('two','b',null,'released',2),
      ('deleted-set-listing','c',null,'released',4),
      ('collector-sale','collector',null,'released',100),('unconfirmed-sale','unconfirmed',null,'released',100)`);
    for (const state of ["listed", "paid", "shipped", "delivered", "canceled", "refunded"]) {
      await sql.query("INSERT INTO marketplace_orders(id,seller_id,state,quantity) VALUES($1,'c',$1,500)", [state]);
    }
    await sql.query(`INSERT INTO marketplace_orders(id,seller_id,state,quantity,refund_id) VALUES('refund-id','c','released',500,'re_fixture')`);
    await sql.query(`INSERT INTO marketplace_orders(id,seller_id,state,quantity,refunded_at) VALUES('refund-date','c','released',500,now())`);
    await sql.query(`INSERT INTO marketplace_orders(id,seller_id,buyer_id,state,quantity) VALUES('self-sale','c','c','released',500)`);
    for (const column of ["paid_at", "delivered_at", "released_at"]) {
      await sql.query(`INSERT INTO marketplace_orders(id,seller_id,state,quantity,${column}) VALUES($1,'c','released',500,null)`, [column]);
    }
    const result = await resellerRankings(sql, "b");
    assert.deepEqual(result.rankings.map(s => [s.memberId, s.itemsSold, s.completedSales, s.rank]),
      [["a", 5, 2, 1], ["b", 5, 2, 1], ["c", 4, 1, 3]]);
    assert.equal(result.yourRank?.rank, 1);
    assert.equal(result.rankings.some(s => s.memberId === "collector" || s.memberId === "unconfirmed"), false);
    assert.equal(JSON.stringify(result).includes("private@example.invalid"), false);
    assert.equal(JSON.stringify(result).includes("share_collection"), false);
    assert.deepEqual((await resellerRankings(sql, "zero")).yourRank, {
      memberId: "zero", name: "New reseller", itemsSold: 0, completedSales: 0, rank: null,
    });
    assert.equal((await resellerRankings(sql, "collector")).yourRank, null);

    await sql.query("TRUNCATE marketplace_orders,collector_profiles,listings");
    assert.deepEqual(await resellerRankings(sql, "nobody"), { rankings: [], yourRank: null });
    await sql.query(`INSERT INTO collector_profiles(id,name,member_type,group_confirmed)
      SELECT 'seller-'||i,'Seller '||lpad(i::text,2,'0'),'reseller',true FROM generate_series(1,60) i`);
    await sql.query(`INSERT INTO marketplace_orders(id,seller_id,state,quantity)
      SELECT 'order-'||i,'seller-'||i,'released',61-i FROM generate_series(1,60) i`);
    const beyond = await resellerRankings(sql, "seller-60");
    assert.equal(beyond.rankings.length, 50);
    assert.equal(beyond.yourRank?.rank, 60);
    assert.equal(beyond.yourRank?.itemsSold, 1);
  } finally {
    await sql.query("ROLLBACK");
    sql.release();
  }
});

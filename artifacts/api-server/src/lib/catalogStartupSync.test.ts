import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { syncCatalogInTransaction, mergeCollectorStates, syncOriginalPrices, syncRareFacts, syncBehindBucketStories } from "./catalogStartupSync";
import originalPrices from "../data/originalPrices.json";
import rareFacts from "../data/rareFacts.json";
import behindBucketStories from "../data/behindBucketStories.json";
import { bdxDroidStory } from "../data/bdxDroidStory";
import { baymaxMochiStory } from "../data/baymaxMochiStory";
import catalog from "./catalogData";
import { catalogDesigns } from "./catalogDesigns";
import { dollywoodChapelStory } from "../data/dollywoodChapelStory";
import { nightFlightBioluminatorStory } from "../data/nightFlightBioluminatorStory";
import { monsterHunterAirouStory } from "../data/monsterHunterAirouStory";
import { alienPizzaPlanetTruckStory } from "../data/alienPizzaPlanetTruckStory";

test("the BDX Droid guide matches the supplied two-park release dates and prices", () => {
  const disneyland = catalog.find(record => record.id === "336");
  const waltDisneyWorld = catalog.find(record => record.id === "337");
  assert.ok(disneyland);
  assert.ok(waltDisneyWorld);
  assert.equal(disneyland.releaseDate, "2026-05-21");
  assert.equal(waltDisneyWorld.releaseDate, "2026-05-22");
  assert.equal(originalPrices["336"], "$26.99");
  assert.equal(originalPrices["337"], "$29.00");
  assert.match(bdxDroidStory, /Original Walt Disney World price: \$29\.00/);
  assert.match(bdxDroidStory, /Original Disneyland Resort price: \$26\.99/);
  assert.match(bdxDroidStory, /Preliminary Collector's Choice recommendation/);
});

test("the Dollywood chapel page uses the supplied 2026 purchase, pickup and design details", () => {
  const id = "us-dollywood-chapel-holiday-bucket-2026";
  const bucket = catalog.find(record => record.id === id);
  assert.ok(bucket);
  assert.equal(bucket.releaseDate, null);
  assert.match(bucket.datePrecision, /exact in-park release date unconfirmed/i);
  assert.match(bucket.notes, /\$59\.99 plus tax/);
  assert.match(bucket.notes, /general guest pickup begins December 5, 2026/);
  assert.equal(originalPrices[id], "$59.99 + tax");
  assert.match(rareFacts[id], /cornmeal/);
  assert.match(dollywoodChapelStory, /Design Highlights/);
  assert.match(dollywoodChapelStory, /Preservation Tips/);
  assert.match(dollywoodChapelStory, /Display Tips/);
  assert.match(dollywoodChapelStory, /hinged roof that opens to the popcorn compartment/i);
  assert.doesNotMatch(dollywoodChapelStory, /Estimated Market Value|\$85–120|4\.8 \/ 5/);
  assert.match(bucket.releaseHistory[0].notes, /Pickup began November 18/);
});

test("the Harvey Boo Bash bucket is cataloged with only owner-supplied details", () => {
  const id = "us-dollywood-harvey-boo-bash-pumpkin-bucket-2026";
  const bucket = catalog.find(record => record.id === id);
  assert.ok(bucket);
  assert.equal(bucket.name, "Harvey Boo Bash Pumpkin Popcorn Bucket");
  assert.equal(bucket.year, 2026);
  assert.equal(bucket.park, "Dollywood Theme Park");
  assert.equal(bucket.releaseDate, null);
  assert.equal(bucket.imageUrl, null);
  assert.match(bucket.verification, /Owner-supplied/);
  assert.match(bucket.datePrecision, /exact date not supplied/);
  assert.equal(Object.hasOwn(originalPrices, id), false);
});

test("Disneyland Paris Enchanted Christmas buckets keep their distinct 2026 designs and sourced facts", () => {
  const mickey = catalog.find(record => record.id === "370");
  const minnie = catalog.find(record => record.id === "371");
  const priorMickey = catalog.find(record => record.id === "306");
  assert.ok(mickey);
  assert.ok(minnie);
  assert.ok(priorMickey);

  assert.equal(mickey.name, "Mickey Santa Hat Christmas");
  assert.equal(mickey.year, 2026);
  assert.equal(mickey.destination, "Disneyland Paris");
  assert.equal(mickey.park, "Disneyland Park");
  assert.equal(mickey.releaseDate, null);
  assert.equal(mickey.imageUrl, null);
  assert.deepEqual(mickey.characters, ["Mickey Mouse"]);
  assert.deepEqual(mickey.seasons, ["Christmas"]);
  assert.deepEqual(mickey.festivals, ["Disney Enchanted Christmas"]);
  assert.match(mickey.notes, /different from Disneyland Paris's 2025 Mickey Mouse Christmas entry/);
  assert.match(mickey.notes, /November 7, 2026–January 6, 2027/);
  assert.match(mickey.notes, /€15 with sweet popcorn/);
  assert.match(mickey.notes, /Rocket Café in Discoveryland/);
  assert.match(mickey.notes, /crepesandcastles\.com/);

  assert.equal(minnie.name, "Minnie Peppermint Bow Christmas");
  assert.equal(minnie.year, 2026);
  assert.equal(minnie.destination, "Disneyland Paris");
  assert.equal(minnie.park, "Disneyland Park");
  assert.equal(minnie.releaseDate, null);
  assert.equal(minnie.imageUrl, null);
  assert.deepEqual(minnie.characters, ["Minnie Mouse"]);
  assert.deepEqual(minnie.seasons, ["Christmas"]);
  assert.deepEqual(minnie.festivals, ["Disney Enchanted Christmas"]);
  assert.match(minnie.notes, /peppermint center/);
  assert.match(minnie.notes, /€15 with sweet popcorn/);
  assert.equal(originalPrices["370"], "€15 (includes sweet popcorn)");
  assert.equal(originalPrices["371"], "€15 (includes sweet popcorn)");
  assert.notEqual(mickey.id, priorMickey.id);
});

test("the NightFlight page uses the supplied release facts and rich collector guide", () => {
  const id = "us-dollywood-nightflight-bioluminator-bucket-2026";
  const bucket = catalog.find(record => record.id === id);
  assert.ok(bucket);
  assert.equal(bucket.releaseDate, null);
  assert.match(bucket.datePrecision, /first-sale date unconfirmed/i);
  assert.equal(originalPrices[id], "$29.99");
  assert.match(bucket.notes, /Showstreet Snacks/);
  assert.match(bucket.notes, /Skyview Snacks/);
  assert.match(rareFacts[id], /Cora and Jasper Oakley/);
  assert.match(nightFlightBioluminatorStory, /2026 Best Attraction-Inspired Dollywood Popcorn Bucket/);
  assert.match(nightFlightBioluminatorStory, /not a confirmed win/i);
  assert.match(nightFlightBioluminatorStory, /not verified completed-sale prices/i);
  assert.match(bucket.releaseHistory[0].notes, /exact first-sale date unconfirmed/i);
});

test("the Monster Hunter Airou page uses the supplied USJ release and collector details", () => {
  const id = "universal-japan-monster-hunter-airou";
  const bucket = catalog.find(record => record.id === id);
  assert.ok(bucket);
  assert.equal(bucket.releaseDate, "2023-01-20");
  assert.equal(bucket.datePrecision, "Exact date");
  assert.match(bucket.park, /near Playing with Curious George/);
  assert.match(bucket.notes, /¥4,000 including caramel popcorn/);
  assert.equal(originalPrices[id], "¥4,000 (includes caramel popcorn)");
  assert.match(monsterHunterAirouStory, /arms, legs, and tail swing/);
  assert.match(monsterHunterAirouStory, /No current resale range is supplied/);
  assert.match(monsterHunterAirouStory, /2023 Best Interactive Video Game-Inspired Popcorn Bucket/);
  assert.match(monsterHunterAirouStory, /Collector's Choice Award Recommendation/);
  assert.doesNotMatch(monsterHunterAirouStory, /Collector's Snapshot/);
  assert.doesNotMatch(monsterHunterAirouStory, /One-Liner/);
  assert.doesNotMatch(monsterHunterAirouStory, /Official Japanese name/);
  assert.match(monsterHunterAirouStory, /game\.watch\.impress\.co\.jp/);
});

test("Gravestone and pumpkin merges preserve choices, details and releases, and exclusions stay removed", async () => {
  const client = await pool.connect();
  const member = `catalog-correction-${randomUUID()}`;
  try {
    await client.query("BEGIN");
    await client.query(`INSERT INTO collector_profiles (id,name,email,phone,group_confirmed)
      VALUES ($1,'Isolated merge test',$2,'5550000000',true)`, [member, `${member}@example.invalid`]);
    for (const [survivor, removed] of [["293", ["301", "302"]], ["96", ["98", "128"]]] as const) {
      for (const id of removed) {
        await client.query(`INSERT INTO buckets (id,name,year,destination,park)
          SELECT $1,name,year,destination,park FROM buckets WHERE id=$2`, [id, survivor]);
      }
      await client.query(`INSERT INTO bucket_states (member_id,bucket_id,owned,wishlisted,purchase_price,memory)
        VALUES ($1,$2,true,false,20,'Owned before merge'),($1,$3,false,true,30,'Wish before merge')`, [member, ...removed]);
      await client.query(`INSERT INTO listings (member_id,bucket_id,type,price,condition,notes)
        VALUES ($1,$2,'sale',40,'Good','Same offer'),($1,$3,'sale',40,'Good','Same offer')`, [member, ...removed]);
    }
    for (const id of ["322", "292", "77"]) {
      await client.query(`INSERT INTO buckets (id,name,year,destination,park)
        VALUES ($1,'Excluded test bucket',2025,'Test','Test') ON CONFLICT DO NOTHING`, [id]);
      await client.query(`INSERT INTO bucket_states (member_id,bucket_id,owned) VALUES ($1,$2,true)`, [member, id]);
    }
    const result = await syncCatalogInTransaction(client);
    assert.equal(result.records, catalog.length);
    assert.equal(result.photos, catalog.filter(bucket => bucket.imageUrl).length);
    for (const id of ["293", "96"]) {
      const state = (await client.query("SELECT * FROM bucket_states WHERE member_id=$1 AND bucket_id=$2", [member, id])).rows[0];
      assert.equal(state.owned, true);
      assert.equal(state.wishlisted, true);
      assert.ok(state.memory.includes("Owned before merge"));
      assert.ok(state.memory.includes("Wish before merge"));
      assert.equal((await client.query("SELECT * FROM listings WHERE member_id=$1 AND bucket_id=$2", [member, id])).rowCount, 1);
      const row = (await client.query("SELECT * FROM buckets WHERE id=$1", [id])).rows[0];
      assert.equal(row.release_history.length, 3);
      assert.ok(row.release_history.every((release: { releaseDate: string }) => /^\d{4}-\d{2}-\d{2}$/.test(release.releaseDate)));
    }
    assert.equal((await client.query("SELECT * FROM buckets WHERE id=ANY($1::text[])", [["322", "292", "77", "301", "302", "98", "128"]])).rowCount, 0);
    const before = (await client.query("SELECT to_jsonb(s) AS data FROM bucket_states s WHERE member_id=$1 ORDER BY bucket_id", [member])).rows;
    await syncCatalogInTransaction(client);
    assert.deepEqual((await client.query("SELECT to_jsonb(s) AS data FROM bucket_states s WHERE member_id=$1 ORDER BY bucket_id", [member])).rows, before);
    const resolver = catalogDesigns([{ releaseId: "293", canonicalId: "293" }, { releaseId: "96", canonicalId: "96" }]);
    assert.equal(resolver.canonicalDesignId("301"), "293");
    assert.equal(resolver.canonicalDesignId("302"), "293");
    assert.equal(resolver.canonicalDesignId("98"), "96");
    assert.equal(resolver.canonicalDesignId("128"), "96");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("original prices sync verbatim and price-only updates preserve other data (rolled back)", async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const snapshot = async () => (await client.query(`SELECT jsonb_agg(to_jsonb(b)-'original_price' ORDER BY id) AS data FROM buckets b`)).rows[0].data;
    const before = await snapshot();
    await syncOriginalPrices(client);
    const rows = (await client.query("SELECT id,original_price FROM buckets WHERE original_price IS NOT NULL")).rows;
    assert.equal(rows.length, Object.keys(originalPrices).length);
    assert.deepEqual(Object.fromEntries(rows.map(r => [r.id, r.original_price])), originalPrices);
    assert.equal((await client.query("SELECT original_price FROM buckets WHERE id='1'")).rows[0].original_price, null);
    await syncOriginalPrices(client, { "208": "¥2,500 + Tax" });
    assert.equal((await client.query("SELECT original_price FROM buckets WHERE id='208'")).rows[0].original_price, "¥2,500 + Tax");
    assert.equal((await client.query("SELECT original_price FROM buckets WHERE id='219'")).rows[0].original_price, "$28.00");
    assert.deepEqual(await snapshot(), before);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("rare facts bundle syncs all supplied texts and fact-only updates preserve other data (rolled back)", async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    assert.equal(Object.keys(rareFacts).length, 283);
    const snapshot = async () => (await client.query("SELECT jsonb_agg(to_jsonb(b)-'rare_fact' ORDER BY id) AS data FROM buckets b")).rows[0].data;
    const originalPriceCountBefore = (await client.query("SELECT count(original_price)::int AS n FROM buckets")).rows[0].n;
    const before = await snapshot();
    await syncRareFacts(client);
    const rows = (await client.query("SELECT id,rare_fact FROM buckets WHERE rare_fact IS NOT NULL")).rows;
    assert.equal(rows.length, Object.keys(rareFacts).length);
    assert.deepEqual(Object.fromEntries(rows.map(row => [row.id, row.rare_fact])), rareFacts);
    assert.equal((await client.query("SELECT rare_fact FROM buckets WHERE id='1'")).rows[0].rare_fact, null);
    // A real existing bucket is changed only inside this rolled-back transaction.
    await syncRareFacts(client, { "1": "Temporary test fact" });
    await syncRareFacts(client, {});
    assert.equal((await client.query("SELECT rare_fact FROM buckets WHERE id='1'")).rows[0].rare_fact, "Temporary test fact");
    assert.equal((await client.query("SELECT rare_fact FROM buckets WHERE id='2'")).rows[0].rare_fact, rareFacts["2"]);
    await syncRareFacts(client, { "1": null });
    assert.equal((await client.query("SELECT rare_fact FROM buckets WHERE id='1'")).rows[0].rare_fact, null);
    assert.deepEqual(await snapshot(), before);
    assert.equal((await client.query("SELECT count(original_price)::int AS n FROM buckets")).rows[0].n, originalPriceCountBefore);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("Behind the Bucket story bundle syncs supplied stories and leaves omitted buckets unchanged (rolled back)", async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("UPDATE buckets SET behind_bucket_story='Temporary test story' WHERE id='1'");
    await syncBehindBucketStories(client);
    assert.equal(
      (await client.query("SELECT behind_bucket_story FROM buckets WHERE id='2'")).rows[0].behind_bucket_story,
      behindBucketStories["2"],
    );
    assert.equal(
      (await client.query("SELECT behind_bucket_story FROM buckets WHERE id='347'")).rows[0].behind_bucket_story,
      baymaxMochiStory,
    );
    assert.equal(
      (await client.query("SELECT behind_bucket_story FROM buckets WHERE id='337'")).rows[0].behind_bucket_story,
      bdxDroidStory,
    );
    assert.equal(
      (await client.query("SELECT behind_bucket_story FROM buckets WHERE id='us-dollywood-chapel-holiday-bucket-2026'")).rows[0].behind_bucket_story,
      dollywoodChapelStory,
    );
    assert.equal(
      (await client.query("SELECT behind_bucket_story FROM buckets WHERE id='us-dollywood-nightflight-bioluminator-bucket-2026'")).rows[0].behind_bucket_story,
      nightFlightBioluminatorStory,
    );
    assert.equal(
      (await client.query("SELECT behind_bucket_story FROM buckets WHERE id='universal-japan-monster-hunter-airou'")).rows[0].behind_bucket_story,
      monsterHunterAirouStory,
    );
    assert.equal(
      (await client.query("SELECT behind_bucket_story FROM buckets WHERE id='235'")).rows[0].behind_bucket_story,
      alienPizzaPlanetTruckStory,
    );
    const {rows:[figment]} = await client.query("SELECT behind_bucket_story FROM buckets WHERE id='369'");
    assert.match(figment.behind_bucket_story, /app's \$65 preorder/);
    assert.doesNotMatch(figment.behind_bucket_story, /\$55 preorder/);
    assert.equal(
      (await client.query("SELECT behind_bucket_story FROM buckets WHERE id='1'")).rows[0].behind_bucket_story,
      "Temporary test story",
    );
    await syncBehindBucketStories(client, { "2": "Revised test story" });
    assert.equal(
      (await client.query("SELECT behind_bucket_story FROM buckets WHERE id='2'")).rows[0].behind_bucket_story,
      "Revised test story",
    );
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("collector state merge unions choices and retains conflicting purchase details", () => {
  const merged = mergeCollectorStates([
    { bucket_id: "3", owned: true, wishlisted: false, purchase_price: "12.00", purchase_location: "Magic Kingdom", memory: "First trip", updated_at: "2026-01-01" },
    { bucket_id: "6", owned: false, wishlisted: true, purchase_price: "18.00", purchase_location: "A collector", memory: "Birthday", updated_at: "2026-02-01" },
  ]);
  assert.equal(merged.owned, true);
  assert.equal(merged.wishlisted, true);
  assert.equal(merged.purchasePrice, "18.00");
  for (const text of ["12.00", "18.00", "Magic Kingdom", "A collector", "First trip", "Birthday"])
    assert.ok(merged.memory?.includes(text));
});

test("Mickey Mummy retains its debut data and unions selections without including Stitch", async () => {
  const client=await pool.connect();
  const memberId=`mickey-mummy-test-${randomUUID()}`;
  try {
    await client.query("BEGIN");
    await client.query(`INSERT INTO buckets (id,name,year,destination,park)
      SELECT id,'Mickey Mummy Glow-in-the-Dark',2022,'Fixture','Fixture'
      FROM unnest(ARRAY['167','169']) id ON CONFLICT DO NOTHING`);
    const stitch=(await client.query("SELECT to_jsonb(b) AS data FROM buckets b WHERE id IN ('294','295') ORDER BY id")).rows;
    const canonical=(await client.query("SELECT image_url,original_price,rare_fact FROM buckets WHERE id='154'")).rows;
    await client.query(`INSERT INTO collector_profiles (id,name,email,phone,group_confirmed)
      VALUES ($1,'Isolated Mickey Mummy test',$2,'',true)`,[memberId,`${memberId}@example.invalid`]);
    await client.query(`INSERT INTO bucket_states (member_id,bucket_id,owned,wishlisted,purchase_price,purchase_location,memory)
      VALUES ($1,'154',true,false,20,'Magic Kingdom','Debut memory'),
      ($1,'167',true,false,24,'Halloween party','Party memory'),
      ($1,'169',false,true,26,'Disneyland','California memory')`,[memberId]);
    await client.query(`INSERT INTO listings (member_id,bucket_id,type,price,condition,notes)
      VALUES ($1,'167','sale',40,'Good','Same offer'),($1,'169','sale',40,'Good','Same offer')`,[memberId]);
    await client.query(`INSERT INTO bucket_contributions (member_id,bucket_id,information)
      VALUES ($1,'169','Keep this member submission')`,[memberId]);
    const result=await syncCatalogInTransaction(client);
    assert.equal(result.records,catalog.length); assert.equal(result.photos,catalog.filter(bucket => bucket.imageUrl).length); assert.equal(result.merged,true);
    assert.deepEqual((await client.query("SELECT image_url,original_price,rare_fact FROM buckets WHERE id='154'")).rows,canonical);
    assert.deepEqual((await client.query("SELECT to_jsonb(b) AS data FROM buckets b WHERE id IN ('294','295') ORDER BY id")).rows,stitch);
    const states=(await client.query("SELECT * FROM bucket_states WHERE member_id=$1",[memberId])).rows;
    assert.equal(states.length,1); assert.equal(states[0].bucket_id,"154");
    assert.equal(states[0].owned,true); assert.equal(states[0].wishlisted,true);
    for(const text of ["Debut memory","Party memory","California memory","20.00","24.00","26.00"]) assert.ok(states[0].memory.includes(text));
    assert.equal((await client.query("SELECT id FROM listings WHERE member_id=$1 AND bucket_id='154'",[memberId])).rowCount,1);
    assert.equal((await client.query("SELECT id FROM bucket_contributions WHERE member_id=$1 AND bucket_id='154'",[memberId])).rowCount,1);
    for(const table of ["bucket_states","listings","bucket_ratings","bucket_contributions","release_alert_deliveries"])
      assert.equal((await client.query(`SELECT * FROM ${table} WHERE bucket_id IN ('167','169')`)).rowCount,0);
    assert.equal((await client.query("SELECT id FROM buckets WHERE id IN ('167','169')")).rowCount,0);
    const resolver=catalogDesigns([{releaseId:"154",canonicalId:"154"}]);
    assert.equal(resolver.canonicalDesignId("167"),"154"); assert.equal(resolver.canonicalDesignId("169"),"154");
    assert.equal(resolver.canonicalDesignId("294"),"294"); assert.equal(resolver.canonicalDesignId("295"),"295");
    const design=resolver.groupCatalogRecords(catalog.filter(row=>row.id==="154"))[0];
    assert.equal(design.name,"Mickey Mummy");
    assert.deepEqual(design.releases.map(row=>row.id),["154","167","169"]);
    assert.ok(design.releases.find(row=>row.id==="167")!.festivals.includes("Halloween Party"));
    assert.ok(design.releases.every(row=>!row.notes?.includes("Updated")));
    assert.equal((await syncCatalogInTransaction(client)).merged,false);
    assert.deepEqual((await client.query("SELECT * FROM bucket_states WHERE member_id=$1",[memberId])).rows,states);
  } finally {
    await client.query("ROLLBACK"); client.release();
  }
});

test("Jack face merge preserves 148 canonical data and the unrelated Jack designs", async () => {
  const client=await pool.connect();
  const memberId=`jack-face-test-${randomUUID()}`;
  try {
    await client.query("BEGIN");
    await client.query(`INSERT INTO buckets (id,name,year,destination,park)
      VALUES ('146','Jack Skellington Glow-in-the-Dark',2021,'Disneyland Resort','Disneyland Resort')
      ON CONFLICT DO NOTHING`);
    const before=(await client.query("SELECT to_jsonb(b) AS data FROM buckets b WHERE id IN ('17','214','293','302') ORDER BY id")).rows;
    const canonical=(await client.query("SELECT image_url,original_price,rare_fact FROM buckets WHERE id='148'")).rows;
    await client.query(`INSERT INTO collector_profiles (id,name,email,phone,group_confirmed)
      VALUES ($1,'Isolated Jack test',$2,'',true)`,[memberId,`${memberId}@example.invalid`]);
    await client.query(`INSERT INTO bucket_states (member_id,bucket_id,owned,wishlisted,purchase_price,purchase_location,memory)
      VALUES ($1,'146',true,false,20,'Disneyland','West coast'),
      ($1,'148',true,true,21,'Magic Kingdom','East coast')`,[memberId]);
    await client.query(`INSERT INTO listings (member_id,bucket_id,type,price,condition,notes)
      VALUES ($1,'146','sale',40,'Good','Identical offer'),($1,'148','sale',40,'Good','Identical offer')`,[memberId]);
    const result=await syncCatalogInTransaction(client);
    assert.equal(result.records,catalog.length); assert.equal(result.photos,catalog.filter(bucket => bucket.imageUrl).length); assert.equal(result.merged,true);
    assert.deepEqual((await client.query("SELECT image_url,original_price,rare_fact FROM buckets WHERE id='148'")).rows,canonical);
    assert.deepEqual((await client.query("SELECT to_jsonb(b) AS data FROM buckets b WHERE id IN ('17','214','293','302') ORDER BY id")).rows,before);
    const states=(await client.query("SELECT * FROM bucket_states WHERE member_id=$1",[memberId])).rows;
    assert.equal(states.length,1); assert.equal(states[0].bucket_id,"148");
    assert.equal(states[0].owned,true); assert.equal(states[0].wishlisted,true);
    for (const text of ["West coast","East coast","20.00","21.00"]) assert.ok(states[0].memory.includes(text));
    assert.equal((await client.query("SELECT id FROM listings WHERE member_id=$1 AND bucket_id='148'",[memberId])).rowCount,1);
    assert.equal((await client.query("SELECT id FROM buckets WHERE id='146'")).rowCount,0);
    const resolver=catalogDesigns([{releaseId:"148",canonicalId:"148"}]);
    assert.equal(resolver.canonicalDesignId("146"),"148");
    const designs=resolver.groupCatalogRecords(catalog.filter(row=>["148","17","214","293","302"].includes(row.id)));
    assert.equal(designs.length,4); // Gravestone 302 is now archived under 293.
    assert.deepEqual(designs.find(row=>row.id==="148")!.releases.map(row=>row.id),["146","148"]);
    assert.equal((await syncCatalogInTransaction(client)).merged,false);
    assert.deepEqual((await client.query("SELECT * FROM bucket_states WHERE member_id=$1",[memberId])).rows,states);
  } finally {
    await client.query("ROLLBACK"); client.release();
  }
});

test("red musical tin combines three resorts without changing either gold tin", async () => {
  const client = await pool.connect();
  const memberId = `red-tin-test-${randomUUID()}`;
  try {
    await client.query("BEGIN");
    await client.query(`INSERT INTO buckets (id,name,year,destination,park)
      SELECT id,'Red tin fixture',2022,'Fixture','Fixture' FROM unnest(ARRAY['179','180']) id ON CONFLICT DO NOTHING`);
    const goldBefore=(await client.query("SELECT to_jsonb(b) AS data FROM buckets b WHERE id IN ('219','309') ORDER BY id")).rows;
    const canonicalBefore=(await client.query("SELECT image_url,original_price,rare_fact FROM buckets WHERE id='177'")).rows;
    await client.query(`INSERT INTO collector_profiles (id,name,email,phone,group_confirmed)
      VALUES ($1,'Isolated red tin test',$2,'',true)`, [memberId,`${memberId}@example.invalid`]);
    await client.query(`INSERT INTO bucket_states (member_id,bucket_id,owned,wishlisted,purchase_price,purchase_location,memory)
      VALUES ($1,'177',true,false,28,'Magic Kingdom','First party'),
      ($1,'179',true,true,28.25,'Disneyland','Second resort'),
      ($1,'180',true,false,35,'Hong Kong Disneyland','Third resort')`, [memberId]);
    await client.query(`INSERT INTO listings (member_id,bucket_id,type,price,shipping_price,condition,notes)
      VALUES ($1,'179','sale',50,5,'Good','Identical offer'),
      ($1,'180','sale',50,5,'Good','Identical offer')`, [memberId]);
    await client.query(`INSERT INTO bucket_contributions (member_id,bucket_id,information)
      VALUES ($1,'180','Keep this red tin submission')`, [memberId]);
    const result=await syncCatalogInTransaction(client);
    assert.equal(result.records,catalog.length); assert.equal(result.photos,catalog.filter(bucket => bucket.imageUrl).length); assert.equal(result.merged,true);
    assert.deepEqual((await client.query("SELECT image_url,original_price,rare_fact FROM buckets WHERE id='177'")).rows,canonicalBefore);
    assert.deepEqual((await client.query("SELECT to_jsonb(b) AS data FROM buckets b WHERE id IN ('219','309') ORDER BY id")).rows,goldBefore);
    const record=(await client.query("SELECT * FROM buckets WHERE id='177'")).rows[0];
    assert.equal(record.name,"Red Christmas Rotating Musical Tin");
    assert.deepEqual(record.release_history.map((r:{id:string})=>r.id),["177","179","180"]);
    const states=(await client.query("SELECT * FROM bucket_states WHERE member_id=$1",[memberId])).rows;
    assert.equal(states.length,1); assert.equal(states[0].bucket_id,"177");
    assert.equal(states[0].owned,true); assert.equal(states[0].wishlisted,true);
    for (const detail of ["First party","Second resort","Third resort","28.00","28.25","35.00"])
      assert.ok(states[0].memory.includes(detail));
    assert.equal((await client.query("SELECT id FROM listings WHERE member_id=$1 AND bucket_id='177'",[memberId])).rowCount,1);
    assert.equal((await client.query("SELECT id FROM bucket_contributions WHERE member_id=$1 AND bucket_id='177'",[memberId])).rowCount,1);
    for (const table of ["bucket_states","listings","bucket_contributions","bucket_ratings","release_alert_deliveries"])
      assert.equal((await client.query(`SELECT * FROM ${table} WHERE bucket_id IN ('179','180')`)).rowCount,0);
    assert.equal((await client.query("SELECT id FROM buckets WHERE id IN ('179','180')")).rowCount,0);
    const resolver=catalogDesigns([{releaseId:"177",canonicalId:"177"}]);
    assert.equal(resolver.canonicalDesignId("179"),"177");
    assert.equal(resolver.canonicalDesignId("180"),"177");
    assert.equal(resolver.canonicalDesignId("219"),"219");
    const designs=resolver.groupCatalogRecords(catalog.filter(row=>["177","219","309"].includes(row.id)));
    assert.equal(designs.length,3);
    assert.equal(designs.find(row=>row.id==="177")!.releases.length,3);
    assert.equal((await syncCatalogInTransaction(client)).merged,false);
    assert.deepEqual((await client.query("SELECT * FROM bucket_states WHERE member_id=$1",[memberId])).rows,states);
  } finally {
    await client.query("ROLLBACK"); client.release();
  }
});

test("Disney100 balloon merge keeps 188 photo/price, preserves 193 and member data, and is repeatable", async () => {
  const client = await pool.connect();
  const memberId = `disney100-test-${randomUUID()}`;
  try {
    await client.query("BEGIN");
    await client.query(`INSERT INTO buckets (id,name,year,destination,park,rare_fact)
      VALUES ('189','Disney100 Purple & Platinum',2023,'Walt Disney World','EPCOT / resort-wide',$1)
      ON CONFLICT DO NOTHING`, [rareFacts["188"]]);
    const purpleBefore=(await client.query("SELECT to_jsonb(b) AS data FROM buckets b WHERE id='193'")).rows;
    const canonicalBefore=(await client.query("SELECT image_url,original_price FROM buckets WHERE id='188'")).rows;
    await client.query("UPDATE buckets SET rare_fact='Superseded fact' WHERE id='188'");
    await client.query(`INSERT INTO collector_profiles (id,name,email,phone,group_confirmed)
      VALUES ($1,'Isolated Disney100 test',$2,'',true)`, [memberId,`${memberId}@example.invalid`]);
    await client.query(`INSERT INTO bucket_states (member_id,bucket_id,owned,wishlisted,purchase_price,purchase_location,memory)
      VALUES ($1,'188',true,false,19.50,'Disneyland','West coast memory'),
      ($1,'189',true,true,13,'EPCOT','East coast memory')`, [memberId]);
    await client.query(`INSERT INTO listings (member_id,bucket_id,type,price,shipping_price,condition,notes)
      VALUES ($1,'188','sale',40,5,'Good','Identical offer'),
      ($1,'189','sale',40,5,'Good','Identical offer'),
      ($1,'189','trade',0,0,'New','Distinct trade copy')`, [memberId]);
    await client.query(`INSERT INTO bucket_contributions (member_id,bucket_id,information)
      VALUES ($1,'189','Preserve this contribution')`, [memberId]);
    await client.query(`INSERT INTO bucket_ratings (member_id,bucket_id,rating)
      VALUES ($1,'189',5)`, [memberId]);
    await client.query(`INSERT INTO release_alert_deliveries (member_id,bucket_id,status)
      VALUES ($1,'188','sent'),($1,'189','pending')`, [memberId]);
    const result=await syncCatalogInTransaction(client);
    assert.equal(result.records,catalog.length); assert.equal(result.photos,catalog.filter(bucket => bucket.imageUrl).length); assert.equal(result.merged,true);
    assert.equal((await client.query("SELECT id FROM buckets WHERE id='189'")).rowCount,0);
    assert.deepEqual((await client.query("SELECT image_url,original_price FROM buckets WHERE id='188'")).rows,canonicalBefore);
    assert.deepEqual((await client.query("SELECT to_jsonb(b) AS data FROM buckets b WHERE id='193'")).rows,purpleBefore);
    const record=(await client.query("SELECT * FROM buckets WHERE id='188'")).rows[0];
    assert.equal(record.rare_fact,rareFacts["188"]);
    assert.deepEqual(record.release_history.map((r:{id:string})=>r.id),["188","189"]);
    const states=(await client.query("SELECT * FROM bucket_states WHERE member_id=$1",[memberId])).rows;
    assert.equal(states.length,1); assert.equal(states[0].bucket_id,"188");
    assert.equal(states[0].owned,true); assert.equal(states[0].wishlisted,true);
    for (const detail of ["West coast memory","East coast memory","19.50","13.00"]) assert.ok(states[0].memory.includes(detail));
    assert.equal((await client.query("SELECT id FROM listings WHERE member_id=$1 AND bucket_id='188'",[memberId])).rowCount,2);
    for (const table of ["bucket_states","listings","bucket_contributions","bucket_ratings","release_alert_deliveries"])
      assert.equal((await client.query(`SELECT * FROM ${table} WHERE bucket_id='189'`)).rowCount,0);
    assert.equal((await client.query("SELECT * FROM bucket_contributions WHERE member_id=$1 AND bucket_id='188'",[memberId])).rowCount,1);
    assert.equal((await client.query("SELECT * FROM release_alert_deliveries WHERE member_id=$1 AND bucket_id='188' AND status='sent'",[memberId])).rowCount,1);
    const resolver=catalogDesigns([{releaseId:"188",canonicalId:"188"}]);
    assert.equal(resolver.canonicalDesignId("189"),"188");
    assert.equal(resolver.canonicalDesignId("193"),"193");
    const designs=resolver.groupCatalogRecords(catalog.filter(row=>["188","193"].includes(row.id)));
    assert.equal(designs.length,2);
    assert.equal(designs.find(row=>row.id==="188")!.releases.length,2);
    assert.equal((await syncCatalogInTransaction(client)).merged,false);
    assert.deepEqual((await client.query("SELECT * FROM bucket_states WHERE member_id=$1",[memberId])).rows,states);
  } finally {
    await client.query("ROLLBACK"); client.release();
  }
});

test("modern Elf merge preserves canonical data, legacy designs, member details and paid-order listings", async () => {
  const client = await pool.connect();
  const memberId = `elf-merge-test-${randomUUID()}`;
  try {
    await client.query("BEGIN");
    await client.query(`INSERT INTO buckets (id,name,year,destination,park)
      SELECT id,'Mickey Elf',2024,'Fixture','Fixture' FROM unnest(ARRAY['256','259']) id ON CONFLICT DO NOTHING`);
    const before = (await client.query("SELECT id,to_jsonb(b) AS data FROM buckets b WHERE id=ANY($1::text[])", [["30","113","311"]])).rows;
    const guideBefore = (await client.query("SELECT to_jsonb(v) AS data FROM bucket_market_values v WHERE bucket_id='311'")).rows;
    const groupsBefore = (await client.query("SELECT * FROM catalog_design_members WHERE release_id IN ('30','113') ORDER BY release_id")).rows;
    await client.query(`INSERT INTO collector_profiles (id,name,email,phone,group_confirmed)
      VALUES ($1,'Isolated Elf test',$2,'',true)`, [memberId,`${memberId}@example.invalid`]);
    await client.query(`INSERT INTO bucket_states (member_id,bucket_id,owned,wishlisted,purchase_price,purchase_location,memory)
      VALUES ($1,'256',true,false,27.25,'Magic Kingdom','Party memory'),
      ($1,'259',false,true,33.49,'Disneyland','Holiday memory'),($1,'311',true,false,27,'EPCOT','Canonical memory')`, [memberId]);
    await client.query(`INSERT INTO listings (member_id,bucket_id,type,price,shipping_price,condition,notes)
      VALUES ($1,'256','sale',50,5,'Good','Identical'),($1,'259','sale',50,5,'Good','Identical'),
      ($1,'259','sale',50,10,'Good','Identical')`, [memberId]);
    const paidListing = (await client.query(`INSERT INTO listings (member_id,bucket_id,type,price,shipping_price,condition,notes)
      VALUES ($1,'256','sale',50,5,'Good','Identical') RETURNING id`, [memberId])).rows[0].id;
    const orderId = randomUUID();
    await client.query(`INSERT INTO marketplace_orders (id,listing_id,buyer_id,seller_id,bucket_id,bucket_name,seller_account_id,
      state,item_cents,shipping_cents,gross_cents,fee_cents,net_cents)
      VALUES ($1,$2,$3,$3,'256','Mickey Elf','acct_isolated_fixture','paid',5000,500,5500,275,5225)`,
      [orderId,paidListing,memberId]);
    const result = await syncCatalogInTransaction(client);
    assert.equal(result.records,catalog.length); assert.equal(result.photos,catalog.filter(bucket => bucket.imageUrl).length);
    const rows = (await client.query("SELECT * FROM bucket_states WHERE member_id=$1", [memberId])).rows;
    assert.equal(rows.length,1); assert.equal(rows[0].bucket_id,"311");
    assert.equal(rows[0].owned,true); assert.equal(rows[0].wishlisted,true);
    for (const text of ["Party memory","Holiday memory","Canonical memory","27.25","33.49"]) assert.ok(rows[0].memory.includes(text));
    const listings = (await client.query("SELECT bucket_id,shipping_price FROM listings WHERE member_id=$1", [memberId])).rows;
    assert.equal(listings.length,3); assert.ok(listings.every(row=>row.bucket_id==="311"));
    assert.deepEqual(listings.map(row=>row.shipping_price).sort(),["10.00","5.00","5.00"]);
    const paidOrder=(await client.query("SELECT * FROM marketplace_orders WHERE id=$1",[orderId])).rows[0];
    assert.equal(paidOrder.bucket_id,"311"); assert.equal(paidOrder.listing_id,paidListing);
    assert.equal(paidOrder.state,"paid"); assert.equal(paidOrder.net_cents,5225);
    const modern = (await client.query("SELECT * FROM buckets WHERE id='311'")).rows[0];
    const original = before.find(row=>row.id==="311")!.data;
    for (const column of ["image_url","original_price","rare_fact","owned","year"]) assert.deepEqual(modern[column],original[column]);
    assert.equal(new Date(modern.release_date).toISOString().slice(0,10),original.release_date);
    assert.equal(modern.name,"Mickey Elf");
    assert.deepEqual(modern.release_history.map((release:{id:string})=>release.id),["256","259","311"]);
    assert.deepEqual((await client.query("SELECT to_jsonb(v) AS data FROM bucket_market_values v WHERE bucket_id='311'")).rows,guideBefore);
    for (const id of ["30","113"]) assert.deepEqual((await client.query("SELECT to_jsonb(b) AS data FROM buckets b WHERE id=$1",[id])).rows[0].data,before.find(row=>row.id===id)!.data);
    assert.deepEqual((await client.query("SELECT * FROM catalog_design_members WHERE release_id IN ('30','113') ORDER BY release_id")).rows,groupsBefore);
    const membership=(await client.query("SELECT release_id,canonical_id FROM catalog_design_members")).rows;
    const resolver=catalogDesigns(membership.map(row=>({releaseId:row.release_id,canonicalId:row.canonical_id})));
    assert.equal(resolver.canonicalDesignId("256"),"311");
    assert.equal(resolver.canonicalDesignId("259"),"311");
    assert.equal(resolver.canonicalDesignId("311"),"311");
    assert.equal((await client.query("SELECT id FROM buckets WHERE id IN ('256','259')")).rowCount,0);
    const again=await syncCatalogInTransaction(client);
    assert.equal(again.merged,false);
    assert.deepEqual((await client.query("SELECT * FROM bucket_states WHERE member_id=$1",[memberId])).rows,rows);
  } finally {
    await client.query("ROLLBACK"); client.release();
  }
});

test("startup sync preserves member data, merges four releases, and is idempotent (rolled back)", async () => {
  const client = await pool.connect();
  const memberId = `catalog-sync-test-${randomUUID()}`;
  try {
    await client.query("BEGIN");
    // Restore only fixtures for retired IDs when testing after the real merge.
    // They exist solely in this transaction and are always rolled back.
    await client.query(`INSERT INTO buckets (id,name,year,destination,park)
      SELECT id,'Mickey Ghost',2010,'Walt Disney World','Magic Kingdom'
      FROM unnest(ARRAY['3','6','10','206']) id ON CONFLICT DO NOTHING`);
    await client.query(`INSERT INTO collector_profiles (id,name,email,phone,group_confirmed)
      VALUES ($1,'Sync test',$2,'',true)`, [memberId, `${memberId}@example.invalid`]);
    await client.query(`INSERT INTO bucket_states
      (member_id,bucket_id,owned,wishlisted,purchase_price,purchase_location,memory)
      VALUES ($1,'3',true,false,12,'Magic Kingdom','First trip'),
        ($1,'6',false,true,18,'Collector trade','Birthday'),
        ($1,'206',true,true,10,'Test removal','Remove only this bucket')`, [memberId]);
    await client.query(`INSERT INTO bucket_ratings (member_id,bucket_id,rating,design_appeal)
      VALUES ($1,'3',4,3),($1,'6',5,NULL)`, [memberId]);
    await client.query(`INSERT INTO listings (member_id,bucket_id,type,price,condition,notes)
      VALUES ($1,'3','sale',20,'Good','Duplicate offer'),($1,'6','sale',20,'Good','Duplicate offer'),
        ($1,'10','trade',0,'New','Different physical copy'),
        ($1,'206','sale',10,'Good','Excluded standard bucket')`, [memberId]);
    await client.query(`INSERT INTO bucket_contributions (member_id,bucket_id,information)
      VALUES ($1,'10','Keep this pending submission')`, [memberId]);
    await client.query(`INSERT INTO release_alert_deliveries (member_id,bucket_id,status)
      VALUES ($1,'3','sent'),($1,'6','pending')`, [memberId]);
    const accountsBefore = (await client.query("SELECT count(*) FROM collector_profiles")).rows;
    const first = await syncCatalogInTransaction(client);
    assert.equal(first.records, catalog.length);
    assert.equal(first.photos, catalog.filter(bucket => bucket.imageUrl).length);
    assert.equal(first.merged, true);
    const [state] = (await client.query("SELECT * FROM bucket_states WHERE member_id=$1", [memberId])).rows;
    assert.equal(state.bucket_id, "2");
    assert.equal(state.owned, true);
    assert.equal(state.wishlisted, true);
    for (const value of ["First trip", "Birthday", "12.00", "18.00", "Magic Kingdom", "Collector trade"])
      assert.ok(state.memory.includes(value));
    assert.equal((await client.query("SELECT * FROM listings WHERE member_id=$1", [memberId])).rowCount, 2);
    assert.equal((await client.query("SELECT * FROM bucket_ratings WHERE member_id=$1", [memberId])).rowCount, 1);
    assert.equal((await client.query("SELECT * FROM bucket_contributions WHERE member_id=$1 AND bucket_id='2'", [memberId])).rowCount, 1);
    assert.equal((await client.query("SELECT * FROM release_alert_deliveries WHERE member_id=$1 AND bucket_id='2' AND status='sent'", [memberId])).rowCount, 1);
    assert.deepEqual((await client.query("SELECT count(*) FROM collector_profiles")).rows, accountsBefore);
    assert.ok((await client.query("SELECT * FROM catalog_merge_backups WHERE original_row->>'member_id'=$1", [memberId])).rowCount! >= 10);
    assert.equal((await client.query("SELECT * FROM buckets WHERE id=ANY($1::text[])", [["3","6","10","206"]])).rowCount, 0);
    const record = (await client.query("SELECT * FROM buckets WHERE id='2'")).rows[0];
    assert.equal(record.owned, true);
    assert.equal(record.name, "Mickey Ghost");
    assert.deepEqual(record.release_history.map((r: { id: string }) => r.id), ["2","3","6","10"]);
    const beforeSecond = (await client.query("SELECT to_jsonb(s) AS state FROM bucket_states s WHERE member_id=$1", [memberId])).rows;
    const second = await syncCatalogInTransaction(client);
    assert.equal(second.merged, false);
    assert.deepEqual((await client.query("SELECT to_jsonb(s) AS state FROM bucket_states s WHERE member_id=$1", [memberId])).rows, beforeSecond);
    assert.deepEqual((await client.query("SELECT count(*) FROM collector_profiles")).rows, accountsBefore);
    // Pure resolver verification uses the actual database history shape.
    const design = catalogDesigns([]).groupCatalogRecords([{
      id: record.id, name: record.name, year: record.year, releaseDate: record.release_date,
      datePrecision: record.date_precision, destination: record.destination, park: record.park,
      notes: record.notes, verification: record.verification, characters: record.characters,
      seasons: record.seasons, festivals: record.festivals, owned: record.owned,
      imageUrl: record.image_url, releaseHistory: record.release_history,
    }])[0];
    assert.equal(design.releases.length, 4);
    assert.deepEqual(design.releases.map(r => r.year), [2010,2010,2011,2012]);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test("explicit removal cleans only 206 references and preserves future owner-added designs", async () => {
  const client = await pool.connect();
  const memberId = `catalog-removal-test-${randomUUID()}`;
  const futureId = `future-owner-design-${randomUUID()}`;
  const memberTables = ["bucket_states", "bucket_ratings", "listings", "bucket_contributions", "release_alert_deliveries"];
  try {
    await client.query("BEGIN");
    await client.query(`INSERT INTO buckets (id,name,year,destination,park)
      VALUES ('206','Rogers: The Musical Commemorative',2023,'Disneyland Resort','Disney California Adventure'),
        ($1,'Future owner-approved design',2027,'Owner test','Owner test')
      ON CONFLICT DO NOTHING`, [futureId]);
    await client.query(`INSERT INTO collector_profiles (id,name,email,phone,group_confirmed)
      VALUES ($1,'Removal test',$2,'',true)`, [memberId, `${memberId}@example.invalid`]);
    for (const bucketId of ["206", "7"]) {
      await client.query(`INSERT INTO bucket_states (member_id,bucket_id,owned,wishlisted,memory)
        VALUES ($1,$2,true,true,'Original member memory')`, [memberId, bucketId]);
      await client.query("INSERT INTO bucket_ratings (member_id,bucket_id,rating) VALUES ($1,$2,4)", [memberId, bucketId]);
      await client.query(`INSERT INTO listings (member_id,bucket_id,type,price,condition,notes)
        VALUES ($1,$2,'sale',15,'Good','Original member listing')`, [memberId, bucketId]);
      await client.query(`INSERT INTO bucket_contributions (member_id,bucket_id,information)
        VALUES ($1,$2,'Original member submission')`, [memberId, bucketId]);
      await client.query(`INSERT INTO release_alert_deliveries (member_id,bucket_id,status)
        VALUES ($1,$2,'sent')`, [memberId, bucketId]);
    }
    await client.query(`INSERT INTO catalog_design_members (release_id,canonical_id,confirmed_by)
      VALUES ('206','206','removal-test') ON CONFLICT DO NOTHING`);
    const before: unknown[] = [];
    for (const table of memberTables) {
      before.push((await client.query(`SELECT to_jsonb(t) AS data FROM ${table} t
        WHERE member_id=$1 AND bucket_id='7'`, [memberId])).rows);
    }
    const profileBefore = (await client.query("SELECT to_jsonb(p) AS data FROM collector_profiles p WHERE id=$1", [memberId])).rows;
    const first = await syncCatalogInTransaction(client);
    assert.equal(first.records, catalog.length + 1); // Bundled records plus the unrelated future design.
    assert.equal(first.photos, catalog.filter(bucket => bucket.imageUrl).length);
    assert.equal((await client.query("SELECT id FROM buckets WHERE id='206'")).rowCount, 0);
    for (const [index, table] of memberTables.entries()) {
      assert.equal((await client.query(`SELECT * FROM ${table} WHERE bucket_id='206'`)).rowCount, 0);
      assert.deepEqual((await client.query(`SELECT to_jsonb(t) AS data FROM ${table} t
        WHERE member_id=$1 AND bucket_id='7'`, [memberId])).rows, before[index]);
    }
    assert.equal((await client.query("SELECT * FROM catalog_design_members WHERE release_id='206' OR canonical_id='206'")).rowCount, 0);
    assert.deepEqual((await client.query("SELECT to_jsonb(p) AS data FROM collector_profiles p WHERE id=$1", [memberId])).rows, profileBefore);
    assert.equal((await client.query("SELECT id FROM buckets WHERE id=$1", [futureId])).rowCount, 1);
    await syncCatalogInTransaction(client);
    assert.equal((await client.query("SELECT id FROM buckets WHERE id='206'")).rowCount, 0);
    assert.equal((await client.query("SELECT release_history FROM buckets WHERE id='2'")).rows[0].release_history.length, 4);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});

test.after(async () => { await pool.end(); });

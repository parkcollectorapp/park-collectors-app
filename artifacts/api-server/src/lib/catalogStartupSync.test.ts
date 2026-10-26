import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { syncCatalogInTransaction, mergeCollectorStates, syncOriginalPrices, syncRareFacts } from "./catalogStartupSync";
import originalPrices from "../data/originalPrices.json";
import rareFacts from "../data/rareFacts.json";
import { catalogDesigns } from "./catalogDesigns";

test("original prices sync verbatim and price-only updates preserve other data (rolled back)", async () => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const snapshot = async () => (await client.query(`SELECT jsonb_agg(to_jsonb(b)-'original_price' ORDER BY id) AS data FROM buckets b`)).rows[0].data;
    const before = await snapshot();
    await syncOriginalPrices(client);
    const rows = (await client.query("SELECT id,original_price FROM buckets WHERE original_price IS NOT NULL")).rows;
    assert.equal(rows.length, 255);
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
    assert.equal(Object.keys(rareFacts).length, 295);
    const snapshot = async () => (await client.query("SELECT jsonb_agg(to_jsonb(b)-'rare_fact' ORDER BY id) AS data FROM buckets b")).rows[0].data;
    const before = await snapshot();
    await syncRareFacts(client);
    const rows = (await client.query("SELECT id,rare_fact FROM buckets WHERE rare_fact IS NOT NULL")).rows;
    assert.equal(rows.length, 295);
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
    assert.equal((await client.query("SELECT count(original_price)::int AS n FROM buckets")).rows[0].n, 255);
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
    assert.equal(first.records, 362);
    assert.equal(first.photos, 349);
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
    assert.equal(first.records, 363); // 362 bundled records plus the unrelated future design.
    assert.equal(first.photos, 349);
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

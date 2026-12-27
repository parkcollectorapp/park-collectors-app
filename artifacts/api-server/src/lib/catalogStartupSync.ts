import { pool, type PoolClient } from "@workspace/db";
import catalog from "./catalogData";
import ownerGuide from "../data/ownerCollectorGuide.json";
import originalPrices from "../data/originalPrices.json";
import rareFacts from "../data/rareFacts.json";
import behindBucketStories from "../data/behindBucketStories.json";
import { bdxDroidStory } from "../data/bdxDroidStory";
import { baymaxMochiStory } from "../data/baymaxMochiStory";
import { beautyAndBeastEnchantedRoseStory } from "../data/beautyAndBeastEnchantedRoseStory";
import { dollywoodChapelStory } from "../data/dollywoodChapelStory";
import { nightFlightBioluminatorStory } from "../data/nightFlightBioluminatorStory";
import { monsterHunterAirouStory } from "../data/monsterHunterAirouStory";
import { alienPizzaPlanetTruckStory } from "../data/alienPizzaPlanetTruckStory";
import { doctorDoomThroneStory } from "../data/doctorDoomThroneStory";
import { FIGMENT_HOLIDAY_PREORDER } from "@workspace/api-zod/marketplace-policy";
const figmentStory = behindBucketStories[FIGMENT_HOLIDAY_PREORDER.itemId];
const figmentPriceLabel = `$${(FIGMENT_HOLIDAY_PREORDER.itemCents / 100).toFixed(0)}`;
const defaultBehindBucketStories = {
  ...behindBucketStories,
  "337": bdxDroidStory,
  "131": beautyAndBeastEnchantedRoseStory,
  [FIGMENT_HOLIDAY_PREORDER.itemId]: figmentStory.replace(/\$\d+ preorder/g, `${figmentPriceLabel} preorder`),
  "347": baymaxMochiStory,
  "us-dollywood-chapel-holiday-bucket-2026": dollywoodChapelStory,
  "us-dollywood-nightflight-bioluminator-bucket-2026": nightFlightBioluminatorStory,
  "universal-japan-monster-hunter-airou": monsterHunterAirouStory,
  "235": alienPizzaPlanetTruckStory,
  "auto-buckets-4bdb64d74b812252f6dcc4a9": doctorDoomThroneStory,
};

type Client = PoolClient;
type Row = Record<string, any>;
// A price-only bundle allows later batches to update just this field.
// Omitted IDs remain untouched; explicit null clears a known price.
export async function syncOriginalPrices(client: Client, prices: Record<string, string | null> = originalPrices) {
  for (const [id, price] of Object.entries(prices)) {
    await client.query(
      "UPDATE buckets SET original_price=$2 WHERE id=$1 AND original_price IS DISTINCT FROM $2",
      [id, price],
    );
  }
}
const MERGE = "owner-approved-mickey-ghost";
// Like original prices, rare facts are an independent authoritative field bundle.
// Omitted IDs are not updates; null explicitly clears a previously supplied fact.
export async function syncRareFacts(client: Client, facts: Record<string, string | null> = rareFacts) {
  for (const [id, fact] of Object.entries(facts)) {
    await client.query(
      "UPDATE buckets SET rare_fact=$2 WHERE id=$1 AND rare_fact IS DISTINCT FROM $2",
      [id, fact],
    );
  }
}
// Story content is an independent bundle: omitted bucket IDs are left untouched
// so later batches can add stories without clearing previously supplied text.
export async function syncBehindBucketStories(
  client: Client,
  stories: Record<string, string | null> = defaultBehindBucketStories,
) {
  for (const [id, story] of Object.entries(stories)) {
    await client.query(
      "UPDATE buckets SET behind_bucket_story=$2 WHERE id=$1 AND behind_bucket_story IS DISTINCT FROM $2",
      [id, story],
    );
  }
}
const ALL_IDS = ["2", "3", "6", "10"];
const REMOVED_IDS = ["3", "6", "10"];
const ELF_IDS = ["311", "256", "259"];
const ELF_REMOVED_IDS = ["256", "259"];
const ELF_MERGE = "owner-approved-2024-2025-mickey-elf";
const DISNEY100_IDS = ["188", "189"];
const DISNEY100_REMOVED_IDS = ["189"];
const DISNEY100_MERGE = "owner-approved-disney100-platinum-balloon";
const RED_TIN_IDS = ["177", "179", "180"];
const RED_TIN_REMOVED_IDS = ["179", "180"];
const RED_TIN_MERGE = "owner-approved-red-christmas-musical-tin";
const JACK_IDS = ["148", "146"];
const JACK_REMOVED_IDS = ["146"];
const JACK_MERGE = "owner-approved-2021-jack-skellington-face";
const MICKEY_MUMMY_IDS = ["154", "167", "169"];
const MICKEY_MUMMY_REMOVED_IDS = ["167", "169"];
const MICKEY_MUMMY_MERGE = "owner-approved-mickey-mummy-2021-2022";
// Explicit owner-approved removals only. Absence from a snapshot does NOT
// authorize deleting future owner-added catalog records.
const EXCLUDED_IDS = ["206", "322", "292", "77"];
const RECENT_MERGES = [
  { survivor: "293", removed: ["301", "302"], key: "owner-approved-gravestone" },
  { survivor: "96", removed: ["98", "128"], key: "owner-approved-pumpkin-balloon" },
];
const PLACEHOLDERS = ["22", "25", "63", "166", "244", "245", "247", "264", "298", "303", "308", "348", "364", "370", "371", "us-dollywood-harvey-boo-bash-pumpkin-bucket-2026"];
const BACKUP_TABLES = [
  "buckets", "bucket_states", "bucket_ratings", "bucket_market_values",
  "listings", "bucket_contributions", "release_alert_deliveries", "catalog_design_members",
  "marketplace_orders",
] as const;

async function backupMergeRows(client: Client, merge = MERGE, ids = ALL_IDS) {
  for (const table of BACKUP_TABLES) {
    if (table === "marketplace_orders" && !(await client.query("SELECT to_regclass('marketplace_orders') AS name")).rows[0].name) continue;
    // Table and column names are internal constants, never request input.
    const column = table === "buckets" ? "id" : table === "catalog_design_members" ? "release_id" : "bucket_id";
    await client.query(`
      INSERT INTO catalog_merge_backups (key, merge, table_name, original_row)
      SELECT $1 || ':' || $2 || ':' || md5(to_jsonb(t)::text), $1, $2, to_jsonb(t)
      FROM ${table} t WHERE ${column} = ANY($3::text[])
      ON CONFLICT (key) DO NOTHING`, [merge, table, ids]);
  }
}

export function mergeCollectorStates(rows: Row[]) {
  const sorted = [...rows].sort((a, b) =>
    new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime() ||
    String(a.bucket_id).localeCompare(String(b.bucket_id)));
  const firstValue = (column: string) =>
    sorted.find(row => row[column] !== null && row[column] !== undefined && row[column] !== "")?.[column] ?? null;
  const distinct = (column: string) =>
    [...new Set(sorted.map(row => row[column]).filter(value => value !== null && value !== undefined && value !== "").map(String))];
  const prices = distinct("purchase_price");
  const locations = distinct("purchase_location");
  const memories = distinct("memory");
  // Keep conflicting purchase details visible, not just in the private backup.
  if (prices.length > 1 || locations.length > 1) {
    memories.push("Details preserved from merged releases:\n" + sorted.map(row =>
      `Release ${row.bucket_id}: paid ${row.purchase_price ?? "not recorded"}; acquired at ${row.purchase_location ?? "not recorded"}`,
    ).join("\n"));
  }
  return {
    owned: rows.some(row => row.owned), wishlisted: rows.some(row => row.wishlisted),
    purchasePrice: firstValue("purchase_price"), purchaseLocation: firstValue("purchase_location"),
    memory: memories.join("\n\n") || null, updatedAt: sorted[0].updated_at,
  };
}

async function remapMemberRows(client: Client, canonical = "2", ids = ALL_IDS, removed = REMOVED_IDS) {
  // All identifiers below are internal owner-approved constants, not input.
  const ALL_IDS = ids, REMOVED_IDS = removed;
  const states = (await client.query("SELECT * FROM bucket_states WHERE bucket_id = ANY($1::text[]) FOR UPDATE", [ALL_IDS])).rows;
  for (const memberId of new Set(states.map(row => row.member_id))) {
    const merged = mergeCollectorStates(states.filter(row => row.member_id === memberId));
    await client.query(`INSERT INTO bucket_states
      (member_id,bucket_id,owned,wishlisted,purchase_price,purchase_location,memory,updated_at)
      VALUES ($1,'${canonical}',$2,$3,$4,$5,$6,$7)
      ON CONFLICT (member_id,bucket_id) DO UPDATE SET
      owned=EXCLUDED.owned,wishlisted=EXCLUDED.wishlisted,purchase_price=EXCLUDED.purchase_price,
      purchase_location=EXCLUDED.purchase_location,memory=EXCLUDED.memory,updated_at=EXCLUDED.updated_at`,
    [memberId, merged.owned, merged.wishlisted, merged.purchasePrice, merged.purchaseLocation, merged.memory, merged.updatedAt]);
  }
  await client.query("DELETE FROM bucket_states WHERE bucket_id = ANY($1::text[])", [REMOVED_IDS]);

  const ratings = (await client.query("SELECT * FROM bucket_ratings WHERE bucket_id = ANY($1::text[]) ORDER BY updated_at DESC, bucket_id FOR UPDATE", [ALL_IDS])).rows;
  const columns = ["design_appeal", "overall_assessment", "rarity_limited_production", "interactive_features", "collector_value_potential", "rating"];
  for (const memberId of new Set(ratings.map(row => row.member_id))) {
    const rows = ratings.filter(row => row.member_id === memberId);
    const values = columns.map(column => rows.find(row => row[column] !== null)?.[column] ?? null);
    await client.query(`INSERT INTO bucket_ratings (member_id,bucket_id,${columns.join(",")},updated_at)
      VALUES ($1,'${canonical}',$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (member_id,bucket_id)
      DO UPDATE SET ${columns.map(column => `${column}=EXCLUDED.${column}`).join(",")},updated_at=EXCLUDED.updated_at`,
    [memberId, ...values, rows[0].updated_at]);
  }
  await client.query("DELETE FROM bucket_ratings WHERE bucket_id = ANY($1::text[])", [REMOVED_IDS]);

  // Preserve distinct sale/trade offers (different prices/conditions/notes may be
  // separate physical copies). Only collapse genuinely identical offers.
  const hasOrders = !!(await client.query("SELECT to_regclass('marketplace_orders') AS name")).rows[0].name;
  await client.query(`UPDATE listings SET bucket_id='${canonical}' WHERE bucket_id = ANY($1::text[])`, [REMOVED_IDS]);
  await client.query(`DELETE FROM listings a USING listings b WHERE a.bucket_id='${canonical}' AND b.bucket_id='${canonical}'
    AND a.id>b.id AND a.member_id=b.member_id AND a.type=b.type AND a.price=b.price
    AND a.condition=b.condition AND a.notes=b.notes AND a.shipping_price=b.shipping_price
    AND a.seller_zip IS NOT DISTINCT FROM b.seller_zip AND a.package_weight_oz IS NOT DISTINCT FROM b.package_weight_oz
    AND a.status='listed' AND b.status='listed'
    ${hasOrders ? "AND NOT EXISTS (SELECT 1 FROM marketplace_orders o WHERE o.listing_id IN (a.id,b.id))" : ""}`);
  if (hasOrders) await client.query(`UPDATE marketplace_orders SET bucket_id='${canonical}' WHERE bucket_id=ANY($1::text[])`, [REMOVED_IDS]);
  await client.query(`UPDATE bucket_contributions SET bucket_id='${canonical}' WHERE bucket_id = ANY($1::text[])`, [REMOVED_IDS]);

  // Values and delivery history have unique bucket keys. Keep the newest value
  // and strongest delivery status; originals remain intact in the backup.
  await client.query(`DELETE FROM bucket_market_values a USING bucket_market_values b
    WHERE a.bucket_id=ANY($1::text[]) AND b.bucket_id=ANY($1::text[])
    AND ${canonical === "311"
      ? "((a.bucket_id='311')::int,a.updated_at,a.id)<((b.bucket_id='311')::int,b.updated_at,b.id)"
      : "(a.updated_at,a.id)<(b.updated_at,b.id)"}`, [ALL_IDS]);
  await client.query(`UPDATE bucket_market_values SET bucket_id='${canonical}' WHERE bucket_id=ANY($1::text[])`, [REMOVED_IDS]);
  await client.query(`DELETE FROM release_alert_deliveries a USING release_alert_deliveries b
    WHERE a.bucket_id=ANY($1::text[]) AND b.bucket_id=ANY($1::text[]) AND a.member_id=b.member_id
    AND ((CASE WHEN a.status='sent' THEN 1 ELSE 0 END),a.id)
      < ((CASE WHEN b.status='sent' THEN 1 ELSE 0 END),b.id)`, [ALL_IDS]);
  await client.query(`UPDATE release_alert_deliveries SET bucket_id='${canonical}' WHERE bucket_id=ANY($1::text[])`, [REMOVED_IDS]);
   // Historical releases are not newly announced designs.
  await client.query(`UPDATE release_alert_deliveries SET status='skipped',locked_at=NULL,
    last_error='Historical releases merged; not a new design'
    WHERE bucket_id='${canonical}' AND status IN ('pending','processing','failed')`);
}

/**
 * Data-only sync against this instance's configured database. No DDL, accounts,
 * auth settings, object-storage changes, or alert-enqueue calls.
 * The catalog JSON is bundled into the deployed server by esbuild.
 */
export async function applyRecentCatalogCorrections(client: Client) {
  for (const { survivor, removed, key } of RECENT_MERGES) {
    const ids = [survivor, ...removed];
    const rows = (await client.query("SELECT * FROM buckets WHERE id=ANY($1::text[]) ORDER BY release_date,id", [ids])).rows;
    if (rows.some(row => removed.includes(row.id))) {
      await backupMergeRows(client, key, ids);
      const releases = rows.flatMap(row => row.release_history?.length ? row.release_history : [{
        id: row.id, name: row.name, year: row.year,
        releaseDate: row.release_date instanceof Date ? row.release_date.toISOString().slice(0, 10) : row.release_date,
        destination: row.destination, park: row.park, notes: row.notes, datePrecision: row.date_precision,
      }]);
      await client.query("UPDATE buckets SET release_history=$2::jsonb WHERE id=$1", [survivor, JSON.stringify(releases)]);
      await remapMemberRows(client, survivor, ids, removed);
      await client.query("UPDATE catalog_design_members SET canonical_id=$1 WHERE canonical_id=ANY($2::text[])", [survivor, removed]);
      await client.query("DELETE FROM catalog_design_members WHERE release_id=ANY($1::text[])", [removed]);
      await client.query("DELETE FROM buckets WHERE id=ANY($1::text[])", [removed]);
    }
    await client.query(`INSERT INTO catalog_design_members (release_id,canonical_id,confirmed_by)
      VALUES ($1,$1,$2) ON CONFLICT (release_id) DO UPDATE SET canonical_id=EXCLUDED.canonical_id,confirmed_by=EXCLUDED.confirmed_by
      WHERE catalog_design_members.canonical_id IS DISTINCT FROM EXCLUDED.canonical_id`, [survivor, key]);
  }
}

export async function syncCatalogInTransaction(client: Client) {
  if (catalog.length !== 433 || new Set(catalog.map(row => row.id)).size !== 433 ||
      catalog.some(row => [...EXCLUDED_IDS, ...REMOVED_IDS, ...ELF_REMOVED_IDS, ...DISNEY100_REMOVED_IDS, ...RED_TIN_REMOVED_IDS, ...JACK_REMOVED_IDS, ...MICKEY_MUMMY_REMOVED_IDS, ...RECENT_MERGES.flatMap(merge => merge.removed)].includes(row.id)) ||
      catalog.filter(row => row.imageUrl).length !== 417 ||
      JSON.stringify(catalog.filter(row => !row.imageUrl).map(row => row.id).sort()) !== JSON.stringify([...PLACEHOLDERS].sort()))
    throw new Error("Authoritative catalog failed count/placeholder validation.");
    await client.query("SET LOCAL lock_timeout = '30s'");
    await client.query("SELECT pg_advisory_xact_lock(72819405)");
    // Block concurrent collector writes during this short atomic merge.
    await client.query(`LOCK TABLE buckets,bucket_states,bucket_ratings,bucket_market_values,
      listings,bucket_contributions,release_alert_deliveries,catalog_design_members IN SHARE ROW EXCLUSIVE MODE`);
    const needsMerge = (await client.query("SELECT id FROM buckets WHERE id=ANY($1::text[])", [REMOVED_IDS])).rowCount! > 0;
    const needsElfMerge = (await client.query("SELECT id FROM buckets WHERE id=ANY($1::text[])", [ELF_REMOVED_IDS])).rowCount! > 0;
    const needsDisney100Merge = (await client.query("SELECT id FROM buckets WHERE id=ANY($1::text[])", [DISNEY100_REMOVED_IDS])).rowCount! > 0;
    const needsRedTinMerge = (await client.query("SELECT id FROM buckets WHERE id=ANY($1::text[])", [RED_TIN_REMOVED_IDS])).rowCount! > 0;
    const needsJackMerge = (await client.query("SELECT id FROM buckets WHERE id=ANY($1::text[])", [JACK_REMOVED_IDS])).rowCount! > 0;
    const needsMickeyMummyMerge = (await client.query("SELECT id FROM buckets WHERE id=ANY($1::text[])", [MICKEY_MUMMY_REMOVED_IDS])).rowCount! > 0;
    const needsRecentMerge = (await client.query("SELECT id FROM buckets WHERE id=ANY($1::text[])", [RECENT_MERGES.flatMap(merge => merge.removed)])).rowCount! > 0;
    if (needsMerge) await backupMergeRows(client);
    if (needsElfMerge) await backupMergeRows(client, ELF_MERGE, ELF_IDS);
    if (needsDisney100Merge) await backupMergeRows(client, DISNEY100_MERGE, DISNEY100_IDS);
    if (needsRedTinMerge) await backupMergeRows(client, RED_TIN_MERGE, RED_TIN_IDS);
    if (needsJackMerge) await backupMergeRows(client, JACK_MERGE, JACK_IDS);
    if (needsMickeyMummyMerge) await backupMergeRows(client, MICKEY_MUMMY_MERGE, MICKEY_MUMMY_IDS);
    await applyRecentCatalogCorrections(client);
    for (const row of catalog) {
      await client.query(`INSERT INTO buckets
        (id,name,year,release_date,date_precision,destination,park,notes,verification,characters,seasons,festivals,owned,image_url,release_history)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb)
        ON CONFLICT (id) DO UPDATE SET name=EXCLUDED.name,year=EXCLUDED.year,release_date=EXCLUDED.release_date,
        date_precision=EXCLUDED.date_precision,destination=EXCLUDED.destination,park=EXCLUDED.park,
        notes=EXCLUDED.notes,verification=EXCLUDED.verification,characters=EXCLUDED.characters,
        seasons=EXCLUDED.seasons,festivals=EXCLUDED.festivals,owned=EXCLUDED.owned,
        image_url=EXCLUDED.image_url,release_history=EXCLUDED.release_history`,
      [row.id,row.name,row.year,row.releaseDate,row.datePrecision,row.destination,row.park,row.notes,
        row.verification,row.characters,row.seasons,row.festivals,row.owned,row.imageUrl,JSON.stringify(row.releaseHistory)]);
    }
    if (needsMerge) {
      await remapMemberRows(client);
      await client.query("UPDATE catalog_design_members SET canonical_id='2' WHERE canonical_id=ANY($1::text[])", [REMOVED_IDS]);
      await client.query("DELETE FROM catalog_design_members WHERE release_id=ANY($1::text[])", [REMOVED_IDS]);
      await client.query(`INSERT INTO catalog_design_members (release_id,canonical_id,confirmed_by)
        VALUES ('2','2',$1) ON CONFLICT (release_id) DO UPDATE SET canonical_id='2',confirmed_by=EXCLUDED.confirmed_by`, [MERGE]);
      await client.query("DELETE FROM buckets WHERE id=ANY($1::text[])", [REMOVED_IDS]);
    }
    if (needsElfMerge) {
      await remapMemberRows(client, "311", ELF_IDS, ELF_REMOVED_IDS);
      await client.query("UPDATE catalog_design_members SET canonical_id='311' WHERE canonical_id=ANY($1::text[])", [ELF_REMOVED_IDS]);
      await client.query("DELETE FROM catalog_design_members WHERE release_id=ANY($1::text[])", [ELF_REMOVED_IDS]);
      await client.query("DELETE FROM buckets WHERE id=ANY($1::text[])", [ELF_REMOVED_IDS]);
    }
    // This explicit self-membership prevents exact-name grouping from joining
    // the modern Elf with the untouched 2014/2019 designs.
    await client.query(`INSERT INTO catalog_design_members (release_id,canonical_id,confirmed_by)
      VALUES ('311','311',$1) ON CONFLICT (release_id) DO UPDATE
      SET canonical_id='311',confirmed_by=EXCLUDED.confirmed_by
      WHERE catalog_design_members.canonical_id IS DISTINCT FROM '311'`, [ELF_MERGE]);
    if (needsDisney100Merge) {
      await remapMemberRows(client, "188", DISNEY100_IDS, DISNEY100_REMOVED_IDS);
      await client.query("UPDATE catalog_design_members SET canonical_id='188' WHERE canonical_id=ANY($1::text[])", [DISNEY100_REMOVED_IDS]);
      await client.query("DELETE FROM catalog_design_members WHERE release_id=ANY($1::text[])", [DISNEY100_REMOVED_IDS]);
      await client.query("DELETE FROM buckets WHERE id=ANY($1::text[])", [DISNEY100_REMOVED_IDS]);
    }
    await client.query(`INSERT INTO catalog_design_members (release_id,canonical_id,confirmed_by)
      VALUES ('188','188',$1) ON CONFLICT (release_id) DO UPDATE
      SET canonical_id='188',confirmed_by=EXCLUDED.confirmed_by
      WHERE catalog_design_members.canonical_id IS DISTINCT FROM '188'`, [DISNEY100_MERGE]);
    if (needsRedTinMerge) {
      await remapMemberRows(client, "177", RED_TIN_IDS, RED_TIN_REMOVED_IDS);
      await client.query("UPDATE catalog_design_members SET canonical_id='177' WHERE canonical_id=ANY($1::text[])", [RED_TIN_REMOVED_IDS]);
      await client.query("DELETE FROM catalog_design_members WHERE release_id=ANY($1::text[])", [RED_TIN_REMOVED_IDS]);
      await client.query("DELETE FROM buckets WHERE id=ANY($1::text[])", [RED_TIN_REMOVED_IDS]);
    }
    await client.query(`INSERT INTO catalog_design_members (release_id,canonical_id,confirmed_by)
      VALUES ('177','177',$1) ON CONFLICT (release_id) DO UPDATE
      SET canonical_id='177',confirmed_by=EXCLUDED.confirmed_by
      WHERE catalog_design_members.canonical_id IS DISTINCT FROM '177'`, [RED_TIN_MERGE]);
    if (needsJackMerge) {
      await remapMemberRows(client, "148", JACK_IDS, JACK_REMOVED_IDS);
      await client.query("UPDATE catalog_design_members SET canonical_id='148' WHERE canonical_id=ANY($1::text[])", [JACK_REMOVED_IDS]);
      await client.query("DELETE FROM catalog_design_members WHERE release_id=ANY($1::text[])", [JACK_REMOVED_IDS]);
      await client.query("DELETE FROM buckets WHERE id=ANY($1::text[])", [JACK_REMOVED_IDS]);
    }
    await client.query(`INSERT INTO catalog_design_members (release_id,canonical_id,confirmed_by)
      VALUES ('148','148',$1) ON CONFLICT (release_id) DO UPDATE
      SET canonical_id='148',confirmed_by=EXCLUDED.confirmed_by
      WHERE catalog_design_members.canonical_id IS DISTINCT FROM '148'`, [JACK_MERGE]);
    if (needsMickeyMummyMerge) {
      await remapMemberRows(client, "154", MICKEY_MUMMY_IDS, MICKEY_MUMMY_REMOVED_IDS);
      await client.query("UPDATE catalog_design_members SET canonical_id='154' WHERE canonical_id=ANY($1::text[])", [MICKEY_MUMMY_REMOVED_IDS]);
      await client.query("DELETE FROM catalog_design_members WHERE release_id=ANY($1::text[])", [MICKEY_MUMMY_REMOVED_IDS]);
      await client.query("DELETE FROM buckets WHERE id=ANY($1::text[])", [MICKEY_MUMMY_REMOVED_IDS]);
    }
    await client.query(`INSERT INTO catalog_design_members (release_id,canonical_id,confirmed_by)
      VALUES ('154','154',$1) ON CONFLICT (release_id) DO UPDATE
      SET canonical_id='154',confirmed_by=EXCLUDED.confirmed_by
      WHERE catalog_design_members.canonical_id IS DISTINCT FROM '154'`, [MICKEY_MUMMY_MERGE]);
    // Keep any other releases in an existing production design group together
    // if its old display row was excluded. Never delete those other releases.
    for (const excludedId of EXCLUDED_IDS) {
      const remaining = (await client.query(`SELECT release_id FROM catalog_design_members
        WHERE canonical_id=$1 AND NOT (release_id=ANY($2::text[])) ORDER BY release_id`,
      [excludedId, EXCLUDED_IDS])).rows;
      if (remaining.length) {
        await client.query(`UPDATE catalog_design_members SET canonical_id=$1
          WHERE canonical_id=$2 AND NOT (release_id=ANY($3::text[]))`,
        [remaining[0].release_id, excludedId, EXCLUDED_IDS]);
      }
    }
    await client.query("DELETE FROM catalog_design_members WHERE release_id=ANY($1::text[])", [EXCLUDED_IDS]);
    // All other live bucket references use ON DELETE CASCADE, restricted to
    // the excluded bucket. Accounts and references to other buckets stay intact.
    await client.query("DELETE FROM buckets WHERE id=ANY($1::text[])", [EXCLUDED_IDS]);
    // Authoritative owner values only; never rewrite other designs or member votes.
    // Fractional/partial ratings ship in ownerCollectorGuide.json and are resolved
    // by the API without coercing them into the integer-only member-vote table.
    for (const [bucketId, value] of Object.entries(ownerGuide.marketValues as Record<string, {
      low: number; high: number; method: string; asOf?: string;
    }>)) {
      await client.query(`INSERT INTO bucket_market_values
        (bucket_id,low,high,currency,source_name,source_url,method,observed_sales,as_of)
        SELECT $1,$2,$3,'USD',$4,'',$5,NULL,$6
        WHERE EXISTS (SELECT 1 FROM buckets WHERE id=$1)
        ON CONFLICT (bucket_id) DO UPDATE SET low=EXCLUDED.low,high=EXCLUDED.high,
        currency=EXCLUDED.currency,source_name=EXCLUDED.source_name,source_url=EXCLUDED.source_url,
        method=EXCLUDED.method,observed_sales=EXCLUDED.observed_sales,as_of=EXCLUDED.as_of
        WHERE (bucket_market_values.low,bucket_market_values.high,bucket_market_values.currency,
          bucket_market_values.source_name,bucket_market_values.source_url,bucket_market_values.method,
          bucket_market_values.observed_sales,bucket_market_values.as_of)
        IS DISTINCT FROM (EXCLUDED.low,EXCLUDED.high,EXCLUDED.currency,EXCLUDED.source_name,
          EXCLUDED.source_url,EXCLUDED.method,EXCLUDED.observed_sales,EXCLUDED.as_of)`,
       [bucketId, value.low, value.high, ownerGuide.source, value.method, value.asOf ?? ownerGuide.asOf]);
    }
    const result = (await client.query(`SELECT count(*)::int AS records,
      count(NULLIF(image_url,''))::int AS photos FROM buckets`)).rows[0];
    const synced = (await client.query(`SELECT count(*)::int AS records,
      count(NULLIF(image_url,''))::int AS photos FROM buckets WHERE id=ANY($1::text[])`, [catalog.map(row => row.id)])).rows[0];
    if (synced.records !== catalog.length || synced.photos !== catalog.filter(row => row.imageUrl).length)
      throw new Error(`Catalog sync coverage mismatch; transaction rolled back.`);
    await syncOriginalPrices(client);
    await syncRareFacts(client);
    await syncBehindBucketStories(client);

    // Do not delete future owner-added designs or prevent their next startup.
    return { ...result, placeholders: result.records - result.photos, merged: needsMerge || needsElfMerge || needsDisney100Merge || needsRedTinMerge || needsJackMerge || needsMickeyMummyMerge || needsRecentMerge };
}

export async function syncAuthoritativeCatalog() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await syncCatalogInTransaction(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

import assert from "node:assert/strict";
import { after, test } from "node:test";
import { pool } from "@workspace/db";
import { bundleSellerFees } from "@workspace/api-zod/marketplace-policy";
import { bundleAmounts, checkoutListingIds, checkoutSelection } from "./marketplaceBundles";
import { calculateShipping, verifyShippingQuote } from "./marketplaceShipping";
import { createMarketplaceBundleRequest, createMarketplaceBundleToken, decideMarketplaceBundleRequest } from "./marketplaceBundleLinks";
after(()=>pool.end());

test("bundle fee boundary: 2 full-price platform fees; 3+ get 20%; processing and buyer gross unchanged",()=>{
  const repeated=bundleAmounts([{listingId:1,bucketId:"fixture",title:"Fixture",amountCents:6000,
    productCategory:"bucket",saleUnit:"single",itemCount:1,reviewVersion:1,quantity:3}],2000);
  assert.equal(repeated.grossCents,20000);
  assert.equal(repeated.platformFeeCents,1200);
  assert.equal(repeated.processingFeeCents,628);
  assert.equal(repeated.netCents,18172);
  const bucket={productCategory:"bucket"};
  assert.deepEqual(bundleSellerFees(20000,[bucket,bucket,bucket]),{
    platformFeeCents:1200,processingFeeCents:628,feeCents:1828,netCents:18172,bundleDiscountCents:300,
  });
  assert.equal(bundleSellerFees(20000,[bucket,bucket]).platformFeeCents,1000);
  assert.equal(bundleSellerFees(20000,[bucket,bucket]).bundleDiscountCents,0);
  const mixed=bundleSellerFees(20000,[{productCategory:"pin"},{productCategory:"medallion"},bucket]);
  assert.equal(mixed.platformFeeCents,560);assert.equal(mixed.bundleDiscountCents,140);
  assert.equal(mixed.processingFeeCents,628);
  assert.equal(bundleSellerFees(20000,Array(4).fill(bucket)).platformFeeCents,1600);
  assert.throws(()=>checkoutListingIds(1,[1,1,2]));
  assert.throws(()=>checkoutListingIds(1,[2,3]));
  assert.throws(()=>checkoutListingIds(1,Array.from({length:21},(_,i)=>i+1)));
});

test("isolated same-seller bundles bind all items/versions, enforce availability and combine shipping boxes",async()=>{
  const sql=await pool.connect();
  try {
    for(const name of ["listings","buckets","marketplace_offers","marketplace_bundle_links","bucket_announcement_log"])
      await sql.query(`CREATE TEMP TABLE ${name}(LIKE public.${name} INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    await sql.query("CREATE TEMP TABLE collector_profiles(id text PRIMARY KEY,name text,group_confirmed boolean)");
    await sql.query("CREATE TEMP TABLE member_account_controls(member_id text,suspended_at timestamptz)");
    await sql.query("SET search_path TO pg_temp,public");
    await sql.query("INSERT INTO collector_profiles(id,name,group_confirmed) VALUES('seller','Seller',true),('other','Other',true)");
    await sql.query("INSERT INTO buckets(id,name,year,destination,park) VALUES('bundle-fixture','Bundle fixture',2026,'Fixture','Fixture')");
    await sql.query(`INSERT INTO listings(id,bucket_id,member_id,type,price,seller_zip,condition,review_status)
      VALUES(1,'bundle-fixture','seller','sale',60,'30301','Good','approved'),
      (2,'bundle-fixture','seller','sale',60,'30301','Good','approved'),
      (3,'bundle-fixture','seller','sale',60,'30301','Good','approved'),
      (4,'bundle-fixture','other','sale',60,'30301','Good','approved')`);
    await sql.query(`UPDATE listings SET photo_source='upload',photo_ids='["11111111-1111-4111-8111-111111111111"]'::jsonb`);
    process.env.SESSION_SECRET ??= "test-marketplace-bundle-token-secret";
    const token=await createMarketplaceBundleToken(sql,"seller",[
      {listingId:2,priceCents:7500},{listingId:1,priceCents:7000},
    ]);
    const custom=await checkoutSelection(sql,1,"buyer",[1,2],false,undefined,token);
    assert.deepEqual(custom.items.map(item=>item.amountCents),[7000,7500]);
    assert.equal(custom.listing.price,"145.00");
    const saved=await createMarketplaceBundleRequest(sql,"seller",[
      {listingId:1,priceCents:7000},{listingId:2,priceCents:7500},
    ]);
    await assert.rejects(
      ()=>checkoutSelection(sql,1,"buyer",[1,2],false,undefined,saved.token),
      /buyer must approve/,
    );
    await decideMarketplaceBundleRequest(sql,saved.token,{version:1,action:"approve"});
    const approved=await checkoutSelection(sql,1,"buyer",[1,2],false,undefined,saved.token);
    assert.deepEqual(approved.items.map(item=>item.amountCents),[7000,7500]);
    await assert.rejects(()=>checkoutSelection(sql,1,"buyer",[1,2,4]),/same seller/);
    await assert.rejects(()=>checkoutSelection(sql,1,"seller",[1,2,3]),/own listing/);
    await sql.query("UPDATE listings SET photo_source='catalog',photo_ids='[]'::jsonb WHERE id=1");
    await assert.rejects(()=>checkoutSelection(sql,1,"buyer"),/seller-uploaded photos/);
    await sql.query("UPDATE listings SET created_at='2026-11-13T03:42:25.999Z' WHERE id=1");
    assert.equal((await checkoutSelection(sql,1,"buyer")).rows[0].photo_source,"catalog",
      "a catalog-photo listing created before the rule remains purchasable");
    await sql.query("UPDATE listings SET created_at='2026-11-13T03:42:26.000Z' WHERE id=1");
    await assert.rejects(()=>checkoutSelection(sql,1,"buyer"),/seller-uploaded photos/,
      "listings created at or after the rule cutoff require seller photos");
    await sql.query(`INSERT INTO bucket_announcement_log(source,article_url,article_title,bucket_id,listing_id,status)
      VALUES('fixture','https://example.invalid/announcement-fixture','Announcement fixture','bundle-fixture',1,'published')`);
    assert.equal((await checkoutSelection(sql,1,"buyer")).rows[0].id,1,
      "a published announcement listing keeps its catalog photo and remains purchasable");
    await sql.query("UPDATE bucket_announcement_log SET status='price_pending' WHERE listing_id=1");
    await assert.rejects(()=>checkoutSelection(sql,1,"buyer"),/seller-uploaded photos/,
      "only a published announcement log row exempts a listing from seller photos");
    await sql.query("DELETE FROM bucket_announcement_log WHERE listing_id=1");
    await sql.query(`UPDATE listings SET photo_source='upload',photo_ids='["11111111-1111-4111-8111-111111111111"]'::jsonb WHERE id=1`);
    const selection=await checkoutSelection(sql,1,"buyer",[3,2,1]);
    assert.deepEqual(selection.ids,[1,2,3]);
    const quote=await calculateShipping(selection.listing,"buyer","90210","US",{apiKey:""});
    const signed=verifyShippingQuote(quote.quoteToken,selection.listing,"buyer");
    assert.equal(quote.itemCents,18000);
    assert.equal(signed.parcel.weightOz,192);assert.equal(signed.parcel.height,36);
    await sql.query("UPDATE listings SET review_version=2 WHERE id=3");
    assert.throws(()=>verifyShippingQuote(quote.quoteToken,{...selection.listing,price:"179.99"},"buyer"));
    const changed=await checkoutSelection(sql,1,"buyer",[1,2,3]);
    assert.throws(()=>verifyShippingQuote(quote.quoteToken,changed.listing,"buyer"));
    await sql.query("UPDATE listings SET review_status='pending' WHERE id=3");
    await assert.rejects(()=>checkoutSelection(sql,1,"buyer",[1,2,3]),/owner approval/);
    await sql.query("UPDATE listings SET review_status='approved',status='sold' WHERE id=3");
    await assert.rejects(()=>checkoutSelection(sql,1,"buyer",[1,2,3]),/available/);
    await sql.query("UPDATE listings SET status='listed',seller_zip='90210' WHERE id=3");
    await assert.rejects(()=>checkoutSelection(sql,1,"buyer",[1,2,3]),/ship-from ZIP/);
    await sql.query("UPDATE listings SET bundle_eligible=false WHERE id=1");
    await assert.rejects(()=>checkoutSelection(sql,1,"buyer",[1,2]),/not eligible/);
    await assert.rejects(()=>checkoutSelection(sql,1,"buyer",undefined,false,{"1":2}),/not eligible/);
    const single=await checkoutSelection(sql,1,"buyer");
    assert.equal(single.items.length,1,"opt-out still allows buying one separately");
    await assert.rejects(()=>checkoutSelection(sql,1,"buyer",undefined,false,{"1":0}),/quantities/);
    await assert.rejects(()=>checkoutSelection(sql,1,"buyer",undefined,false,{"99":1}),/quantities/);
  } finally {
    await sql.query("RESET search_path");
    for(const name of ["marketplace_offers","marketplace_bundle_links","bucket_announcement_log","listings","buckets","collector_profiles","member_account_controls"]) await sql.query(`DROP TABLE IF EXISTS pg_temp.${name}`);
    sql.release();
  }
});

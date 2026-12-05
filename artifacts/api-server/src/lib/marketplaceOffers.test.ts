import assert from "node:assert/strict";
import { test, after } from "node:test";
import { pool } from "@workspace/db";
import { negotiateOffer, effectiveOfferListing, offerRows } from "./marketplaceOffers";
import { checkoutSelection } from "./marketplaceBundles";
import { processOfferEmails, notificationPayload } from "./memberNotifications";
after(()=>pool.end());

test("isolated offers: authorization, stale responses, counter, acceptance, private price, email retry and blocks",async()=>{
  const before=(await pool.query("SELECT count(*)::int n FROM collector_profiles")).rows[0].n;
  const client=await pool.connect();
  const tables=["collector_profiles","buckets","listings","marketplace_offers","member_blocks","member_notification_events"];
  try {
    for(const table of tables) await client.query(`CREATE TEMP TABLE ${table}(LIKE public.${table} INCLUDING DEFAULTS INCLUDING CONSTRAINTS INCLUDING INDEXES)`);
    await client.query("SET search_path TO pg_temp,public");
    await client.query(`INSERT INTO collector_profiles(id,name,email,phone) VALUES
      ('buyer','Buyer','offer-buyer@example.invalid','fixture'),
      ('seller','Seller','offer-seller@example.invalid','fixture'),
      ('other','Other','offer-other@example.invalid','fixture'),
      ('bundle-buyer','Bundle Buyer','bundle-buyer@example.invalid','fixture')`);
    await client.query(`INSERT INTO buckets(id,name,year,destination,park) VALUES('fixture','Offer fixture',2026,'fixture','fixture')`);
    await client.query(`INSERT INTO listings(id,bucket_id,member_id,type,price,condition,review_status)
      VALUES(9876,'fixture','seller','sale',60,'Good','approved')`);
    const id=await negotiateOffer(client,"buyer",{listingId:9876,amountCents:4500});
    assert.equal((await offerRows(client,"seller"))[0].status,"pending");
    assert.equal((await offerRows(client,"other")).length,0);
    await assert.rejects(()=>negotiateOffer(client,"buyer",{id,version:1,action:"accept"}),/awaiting/);
    await assert.rejects(()=>negotiateOffer(client,"other",{id,version:1,action:"accept"}),/not found/);
    await negotiateOffer(client,"seller",{id,version:1,action:"counter",amountCents:5000});
    await assert.rejects(()=>negotiateOffer(client,"buyer",{id,version:1,action:"accept"}),/changed/);
    await negotiateOffer(client,"buyer",{id,version:2,action:"accept"});
    const listing=(await client.query("SELECT * FROM listings WHERE id=9876")).rows[0];
    assert.equal((await effectiveOfferListing(client,listing,"buyer")).price,"50.00");
    assert.equal(Number((await effectiveOfferListing(client,listing,"other")).price),60);
    assert.equal(Number(listing.price),60,"asking price unchanged");
    const sent:string[]=[];
    await processOfferEmails(client,async(email)=>{sent.push(email);return "test-provider";});
    assert.equal(sent.length,3);
    await processOfferEmails(client,async()=>{throw new Error("must not resend");});
    assert.equal((await client.query("SELECT count(*)::int n FROM member_notification_events WHERE email_status='sent'")).rows[0].n,3);
    assert.equal(notificationPayload({id:"offer:1:1",kind:"offer",member_id:"seller",source_id:String(id),thread_id:null}).url,"/offers");
    await client.query("UPDATE listings SET review_version=review_version+1 WHERE id=9876");
    assert.equal((await offerRows(client,"buyer"))[0].available,false,"editing the listing invalidates the old negotiated terms");
    await client.query("UPDATE listings SET review_version=1 WHERE id=9876");
    await client.query("UPDATE listings SET price=65 WHERE id=9876");
    assert.equal(Number((await effectiveOfferListing(client,(await client.query("SELECT * FROM listings WHERE id=9876")).rows[0],"buyer")).price),65);
    assert.equal((await offerRows(client,"buyer"))[0].available,false);
    await client.query("INSERT INTO member_blocks(blocker_id,blocked_id) VALUES('seller','other')");
    await assert.rejects(()=>negotiateOffer(client,"other",{listingId:9876,amountCents:4000}),/unavailable/);
    await client.query("DELETE FROM member_blocks");
    const otherId=await negotiateOffer(client,"other",{listingId:9876,amountCents:4000});
    await negotiateOffer(client,"seller",{id:otherId,version:1,action:"decline"});
    assert.equal((await offerRows(client,"other"))[0].status,"declined");
    await processOfferEmails(client,async()=>{throw new Error("provider unavailable");});
    assert.ok((await client.query("SELECT 1 FROM member_notification_events WHERE email_status='retry'")).rowCount);
    await client.query("UPDATE listings SET status='reserved' WHERE id=9876");
    await assert.rejects(()=>negotiateOffer(client,"other",{listingId:9876,amountCents:3500}),/no longer available/);
    await client.query(`INSERT INTO listings(id,bucket_id,member_id,type,price,condition,review_status,seller_zip,created_at)
      VALUES(9877,'fixture','seller','sale',60,'Good','approved','30301','2026-11-12T00:00:00Z')`);
    await client.query(`UPDATE listings SET price=60,status='listed',seller_zip='30301',created_at='2026-11-12T00:00:00Z' WHERE id=9876`);
    const bundleId=await negotiateOffer(client,"bundle-buyer",{listingId:9876,listingIds:[9877,9876],amountCents:9000});
    const sentBundle=(await offerRows(client,"seller")).find(o=>o.id===bundleId)!;
    assert.deepEqual(sentBundle.bundleListingIds,[9876,9877]);
    assert.deepEqual(sentBundle.bundleTitles,["Offer fixture","Offer fixture"]);
    assert.equal(sentBundle.amountCents,9000);
    assert.deepEqual(sentBundle.bundleItemPrices,[]);
    await assert.rejects(()=>negotiateOffer(client,"other",{id:bundleId,version:1,action:"accept"}),/not found/);
    await assert.rejects(()=>negotiateOffer(client,"seller",{id:bundleId,version:1,action:"counter",amountCents:9501,
      bundleItemPrices:[{listingId:9876,amountCents:5000},{listingId:9877,amountCents:4500}]}),/sum/);
    await negotiateOffer(client,"seller",{id:bundleId,version:1,action:"counter",amountCents:9501,
      bundleItemPrices:[{listingId:9876,amountCents:5001},{listingId:9877,amountCents:4500}]});
    await assert.rejects(()=>negotiateOffer(client,"bundle-buyer",{id:bundleId,version:1,action:"accept"}),/changed/);
    await negotiateOffer(client,"bundle-buyer",{id:bundleId,version:2,action:"accept"});
    const bundleOffer=(await offerRows(client,"bundle-buyer")).find(o=>o.id===bundleId)!;
    assert.equal(bundleOffer.available,true);
    assert.deepEqual(bundleOffer.bundleItemPrices,[
      {listingId:9876,amountCents:5001},{listingId:9877,amountCents:4500},
    ]);
    const selected=await checkoutSelection(client,9876,"bundle-buyer",[9876,9877]);
    assert.equal(selected.items.reduce((sum,item)=>sum+item.amountCents,0),9501);
    assert.deepEqual(selected.items.map(item=>item.amountCents),[5001,4500]);
    assert.equal(Number((await checkoutSelection(client,9876,"bundle-buyer")).listing.price),60,
      "a bundle offer never discounts an individual item bought alone");
    await assert.rejects(()=>checkoutSelection(client,9876,"bundle-buyer",[9876,9877],false,{"9876":2}),/one of each/);
    await client.query("UPDATE listings SET price=61 WHERE id=9877");
    assert.equal((await offerRows(client,"bundle-buyer")).find(o=>o.id===bundleId)?.available,false);
    await assert.rejects(()=>checkoutSelection(client,9876,"bundle-buyer",[9876,9877]),/accepted bundle offer is no longer valid/);
  } finally {
    await client.query("RESET search_path");
    for(const table of tables.reverse()) await client.query(`DROP TABLE IF EXISTS pg_temp.${table}`);
    client.release();
  }
  assert.equal((await pool.query("SELECT count(*)::int n FROM collector_profiles")).rows[0].n,before);
});

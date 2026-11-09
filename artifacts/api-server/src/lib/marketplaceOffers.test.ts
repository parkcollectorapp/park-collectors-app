import assert from "node:assert/strict";
import { test, after } from "node:test";
import { pool } from "@workspace/db";
import { negotiateOffer, effectiveOfferListing, offerRows } from "./marketplaceOffers";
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
      ('other','Other','offer-other@example.invalid','fixture')`);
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
    assert.equal(notificationPayload({id:"offer:1:1",kind:"offer",member_id:"seller",source_id:String(id),thread_id:null}).url,"/listings#offers");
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
  } finally {
    await client.query("RESET search_path");
    for(const table of tables.reverse()) await client.query(`DROP TABLE IF EXISTS pg_temp.${table}`);
    client.release();
  }
  assert.equal((await pool.query("SELECT count(*)::int n FROM collector_profiles")).rows[0].n,before);
});

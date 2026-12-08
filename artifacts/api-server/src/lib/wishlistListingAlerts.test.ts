import assert from "node:assert/strict";
import { after, test } from "node:test";
import { pool } from "@workspace/db";
import { enqueueWishlistListingAlerts, wishlistListingStillRelevant } from "./wishlistListingAlerts";
import { processWishlistEmails, processMemberPush, fanOutMemberPush, notificationPayload } from "./memberNotifications";
import { validateResellerItem } from "./resellerListings";
import { referenceCatalogItems } from "@workspace/api-zod/reference-catalog";
import type { NotificationSql } from "./memberNotificationTransport";

after(() => pool.end());
test("wishlist matches: all categories, privacy, moderation, blocks, deduplication, retry and sold stock", async () => {
  const client=await pool.connect();
  await client.query("BEGIN");
  const sql={query:async(text:string,values?:any[])=>{
    if(text==="BEGIN") return client.query("SAVEPOINT fanout");
    if(text==="COMMIT") return client.query("RELEASE SAVEPOINT fanout");
    if(text==="ROLLBACK") return client.query("ROLLBACK TO SAVEPOINT fanout");
    return client.query(text,values);
  }} as unknown as NotificationSql;
  try {
    for(const table of ["collector_profiles","listings","bucket_states","reference_wishlists","catalog_design_members",
      "member_blocks","member_notification_events","member_push_subscriptions","member_push_deliveries"]) {
      await client.query(`CREATE TEMP TABLE ${table}(LIKE public.${table} INCLUDING ALL) ON COMMIT DROP`);
    }
    for (const id of ["seller","bucket-fan","private-fan","blocked","incomplete","reference-fan","other"]) {
      await client.query(`INSERT INTO collector_profiles(id,name,email,phone,group_confirmed,wishlist_private)
        VALUES($1,$1,$2,'', $3,$4)`,[id,`${id}@example.invalid`,id!=="incomplete",id==="private-fan"]);
    }
    await client.query(`INSERT INTO catalog_design_members(release_id,canonical_id,confirmed_by)
      VALUES('old-release','design','owner'),('design','design','owner')`);
    for(const id of ["seller","bucket-fan","private-fan","blocked","incomplete"]) {
      await client.query("INSERT INTO bucket_states(member_id,bucket_id,wishlisted) VALUES($1,'old-release',true)",[id]);
    }
    await client.query("INSERT INTO member_blocks(blocker_id,blocked_id) VALUES('seller','blocked')");
    await client.query(`INSERT INTO listings(id,member_id,bucket_id,type,condition,review_status)
      VALUES(1001,'seller','design','sale','New','pending')`);
    const releases=()=>["old-release","design"];
    await enqueueWishlistListingAlerts(sql,1001,releases);
    assert.equal((await client.query("SELECT count(*)::int n FROM member_notification_events")).rows[0].n,0,"pending listings do not alert");
    await client.query("UPDATE listings SET review_status='approved' WHERE id=1001");
    await enqueueWishlistListingAlerts(sql,1001,releases);
    await enqueueWishlistListingAlerts(sql,1001,releases);
    assert.deepEqual((await client.query("SELECT member_id FROM member_notification_events ORDER BY member_id")).rows.map(r=>r.member_id),
      ["bucket-fan","private-fan"],"one alert per member; private wishlists match; no seller, blocked or incomplete members");
    assert.equal(await wishlistListingStillRelevant(sql,"1001","bucket-fan"),true,"grouped releases still match at delivery");
    assert.equal(await wishlistListingStillRelevant(sql,"1001","other"),false);
    await client.query("UPDATE listings SET type='trade' WHERE id=1001");
    assert.equal(await wishlistListingStillRelevant(sql,"1001","bucket-fan"),false);
    await client.query("UPDATE listings SET type='sale' WHERE id=1001");

    let id=1100;
    for(const category of ["pins","sippers","loungefly","ears","medallions","ice-cream-buckets"]) {
      const item=referenceCatalogItems.find(i=>i.category===category)!;
      const productCategory=category==="pins"?"pin":category==="sippers"?"sipper":category==="medallions"?"medallion":category==="ice-cream-buckets"?"ice-cream-bucket":category;
      const listing=validateResellerItem({bucketId:"",productCategory,itemTitle:item.name,referenceItemId:item.id,photoSource:"upload",photoIds:["fixture-photo"]});
      assert.equal(listing.referenceItemId,item.id);
      assert.equal(validateResellerItem({bucketId:"",productCategory,itemTitle:item.name,photoSource:"upload",photoIds:["fixture-photo"]}).referenceItemId,item.id,"unambiguous exact title links existing-style listings");
      await client.query("INSERT INTO reference_wishlists(member_id,item_id,category) VALUES('reference-fan',$1,$2)",[item.id,category]);
      await client.query(`INSERT INTO listings(id,member_id,product_category,reference_item_id,item_title,type,condition,review_status)
        VALUES($1,'seller',$2,$3,$4,'both','New','approved')`,[++id,productCategory,item.id,item.name]);
      await enqueueWishlistListingAlerts(sql,id,releases);
      assert.equal(await wishlistListingStillRelevant(sql,String(id),"reference-fan"),true);
    }
    assert.equal((await client.query("SELECT count(*)::int n FROM member_notification_events")).rows[0].n,8,"all seven categories alert");
    assert.throws(()=>validateResellerItem({bucketId:"",productCategory:"ears",itemTitle:"Wrong category",referenceItemId:referenceCatalogItems.find(i=>i.category==="pins")!.id,photoSource:"upload",photoIds:["fixture-photo"]}),/does not match/);
    const pushes:object[]=[];
    await client.query(`INSERT INTO member_push_subscriptions(id,member_id,endpoint,p256dh,auth)
      VALUES('device','bucket-fan','https://fcm.googleapis.com/fcm/send/fixture','fixture','fixture')`);
    // The subscription predates this event, as it would in the app.
    await client.query("UPDATE member_push_subscriptions SET created_at=now()-interval '1 day'");
    await fanOutMemberPush(sql);
    await processMemberPush(sql,async(_d,p)=>{pushes.push(p);});
    assert.equal(pushes.length,1);
    assert.match(JSON.stringify(pushes[0]),/\/listings\/1001/);
    assert(!JSON.stringify(pushes[0]).includes("@"),"no email or contact information in push");

    const keys:string[]=[];
    await processWishlistEmails(sql,async(_e,_l,key)=>{keys.push(key);throw new Error("simulated lost email response");});
    assert.equal(keys.length,8);
    const sentKeys=[...keys]; keys.length=0;
    await client.query("UPDATE member_notification_events SET email_next_attempt=now()-interval '1 second'");
    await processWishlistEmails(sql,async(_e,_l,key)=>{keys.push(key);return "confirmed";});
    assert.deepEqual(keys,sentKeys,"retry uses the same provider idempotency key");
    await processWishlistEmails(sql,async()=>{throw new Error("Already sent events must not be delivered again");});
    assert.equal((await client.query("SELECT count(*)::int n FROM member_notification_events WHERE email_status='sent'")).rows[0].n,8);

    await client.query("UPDATE listings SET quantity_available=0 WHERE id=1001");
    assert.equal(await wishlistListingStillRelevant(sql,"1001","bucket-fan"),false,"sold-out listing suppressed");
    await client.query("UPDATE listings SET quantity_available=1 WHERE id=1001");
    await client.query("DELETE FROM bucket_states WHERE member_id='bucket-fan'");
    assert.equal(await wishlistListingStillRelevant(sql,"1001","bucket-fan"),false,"removed wish suppressed");
    await client.query("UPDATE listings SET review_status='pending' WHERE id=1001");
    assert.equal(await wishlistListingStillRelevant(sql,"1001","private-fan"),false,"edited/unapproved listing suppressed");
    await client.query("UPDATE listings SET review_status='approved',status='deleted' WHERE id=1001");
    assert.equal(await wishlistListingStillRelevant(sql,"1001","private-fan"),false);
    const payload=notificationPayload({id:"wishlist:1001:private-fan",member_id:"private-fan",kind:"wishlist",source_id:"1001",thread_id:null});
    assert.equal(payload.title,"An item on your wishlist is for sale!");
    assert(!payload.body.includes("private-fan"));
  } finally {await client.query("ROLLBACK");client.release();}
});

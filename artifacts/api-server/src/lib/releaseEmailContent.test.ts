import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { appBucketUrl, buildCatalogReleaseEmail, buildReleaseEmail } from "./releaseEmailContent";

const original = process.env.POPCORN_APP_URL;
const originalReplyTo = process.env.POPCORN_RELEASES_REPLY_TO;
const bucket = {
  id: "350", name: "Hatbox Ghost Light-Up", releaseDate: "2026-08-07",
  destination: "Walt Disney World", park: "Magic Kingdom",
  imageUrl: "/api/storage/public-objects/bucket-photos/350.jpg",
};
beforeEach(() => {
  process.env.POPCORN_APP_URL = "https://collectors.example.com/";
  delete process.env.POPCORN_RELEASES_REPLY_TO;
});
afterEach(() => {
  if (original === undefined) delete process.env.POPCORN_APP_URL;
  else process.env.POPCORN_APP_URL = original;
  if (originalReplyTo === undefined) delete process.env.POPCORN_RELEASES_REPLY_TO;
  else process.env.POPCORN_RELEASES_REPLY_TO = originalReplyTo;
});

test("links and relative photos use the configured public app origin", () => {
  const email = buildReleaseEmail(bucket);
  assert.match(email.html, /src="https:\/\/collectors\.example\.com\/api\/storage\/public-objects\/bucket-photos\/350\.jpg"/);
  assert.match(email.html, /href="https:\/\/collectors\.example\.com\/bucket\/350"/);
  assert.match(email.text, /https:\/\/collectors\.example\.com\/account/);
  assert.doesNotMatch(email.html, /replit\.dev/);
});
test("catalog release email links to its item and escapes sourced names and locations", () => {
  const email = buildCatalogReleaseEmail({
    name: '<script>Figment & friends</script>',
    category: "ice-cream-buckets",
    location: "EPCOT",
    releaseDate: "2026-12-15",
    path: "/catalog/ice-cream-buckets/auto-item-1",
  });
  assert.match(email.subject, /Figment & friends/);
  assert.match(email.html, /&lt;script&gt;Figment &amp; friends&lt;\/script&gt;/);
  assert.match(email.html, /href="https:\/\/collectors\.example\.com\/catalog\/ice-cream-buckets\/auto-item-1"/);
  assert.match(email.text, /Release date: 2026-12-15/);
  assert.match(email.text, /https:\/\/collectors\.example\.com\/account/);
});
test("monitored bucket announcements include source, app listing, and an accurate price line", () => {
  const email = buildCatalogReleaseEmail({
    name: "Spider-Man Popcorn Bucket",
    category: "buckets",
    location: "Disney California Adventure",
    releaseDate: "2026-12-28",
    path: "/bucket/auto-buckets-example",
    announcement: {
      sourceName: "Disney Food Blog",
      articleUrl: "https://www.disneyfoodblog.com/example-bucket/",
      retailPriceCents: 2499,
      listingPriceCents: 4499,
      listingId: 42,
    },
  });
  assert.match(email.text, /Announcing source: Disney Food Blog/);
  assert.match(email.text, /https:\/\/www\.disneyfoodblog\.com\/example-bucket\//);
  assert.match(email.text, /https:\/\/collectors\.example\.com\/listings\/42/);
  assert.match(email.text, /Available in the app: \$44\.99 \(retail \$24\.99 \+ \$20\) — plus shipping at checkout\./);
  assert.doesNotMatch(email.text, /plus tax, fees, and shipping at checkout/);
  assert.match(email.html, /Announcing source:/);
  assert.match(email.html, /href="https:\/\/www\.disneyfoodblog\.com\/example-bucket\/"/);
});
test("monitored announcement without a price keeps the source and app link but no buy price", () => {
  const email = buildCatalogReleaseEmail({
    name: "Spider-Man Popcorn Bucket",
    category: "buckets",
    location: "Disney California Adventure",
    releaseDate: "2026-12-28",
    path: "/bucket/auto-buckets-example",
    announcement: {
      sourceName: "WDWNT",
      articleUrl: "https://wdwnt.com/example-bucket/",
      retailPriceCents: null,
      listingPriceCents: null,
      listingId: null,
    },
  });
  assert.match(email.text, /Announcing source: WDWNT/);
  assert.match(email.text, /https:\/\/collectors\.example\.com\/bucket\/auto-buckets-example/);
  assert.doesNotMatch(email.text, /Available in the app:/);
});
test("dry-run sample release emails are clearly labeled", () => {
  const email = buildCatalogReleaseEmail({
    name: "Sample Popcorn Bucket", category: "buckets", location: "Sample location",
    releaseDate: null, path: "/releases", sample: true,
  });
  assert.match(email.subject, /^\[SAMPLE\]/);
  assert.match(email.html, /SAMPLE — NOT A REAL RELEASE/);
  assert.match(email.text, /SAMPLE — NOT A REAL RELEASE/);
});
test("bucket links preserve an artifact base path and encode IDs", () => {
  process.env.POPCORN_APP_URL = "https://collectors.example.com/collectors";
  assert.equal(appBucketUrl("a/b"), "https://collectors.example.com/collectors/bucket/a%2Fb");
});
test("email sending fails closed without a published URL", () => {
  delete process.env.POPCORN_APP_URL;
  assert.throws(() => appBucketUrl("350"), /published app URL/);
  process.env.POPCORN_APP_URL = "https://preview.replit.dev";
  assert.throws(() => appBucketUrl("350"), /development preview/);
});
test("photo-less records omit the image and HTML values are escaped", () => {
  const email = buildReleaseEmail({ ...bucket, name: '<script>&"', imageUrl: null });
  assert.doesNotMatch(email.html, /<img|<script>/);
  assert.match(email.html, /&lt;script&gt;&amp;&quot;/);
});
test("smoke-test emails cannot be confused with actual release announcements", () => {
  const email = buildReleaseEmail(bucket, true);
  assert.match(email.subject, /^\[TEST\]/);
  assert.match(email.html, /TEST EMAIL ONLY/);
  assert.match(email.text, /not a new announcement/);
});

test("replies go to the configured contact address", () => {
  process.env.POPCORN_RELEASES_REPLY_TO = " owner@example.com ";
  assert.equal(buildReleaseEmail(bucket).reply_to, "owner@example.com");
});

test("an unconfigured reply address does not override the sender", () => {
  assert.equal(Object.hasOwn(buildReleaseEmail(bucket), "reply_to"), false);
});

test("Figment release emails switch from preorder to Buy now on the release date", () => {
  const figment={...bucket,id:"369",name:"Figment Holiday Sweater",releaseDate:"2026-11-27"};
  const preorder=buildReleaseEmail(figment,false,new Date("2026-11-26T12:00:00-05:00"));
  for(const content of [preorder.html,preorder.text]){
    assert.match(content,/Preorder for \$65 plus shipping calculated before payment/);
    assert.match(content,/not a guarantee/);
    assert.match(content,/no automatic cancellation deadline/);
    assert.match(content,/seller proceeds/);
  }
  const available=buildReleaseEmail(figment,false,new Date("2026-11-27T12:00:00-05:00"));
  for(const content of [available.html,available.text]){
    assert.match(content,/Buy now for \$65 plus shipping calculated before payment/);
    assert.doesNotMatch(content,/Preorder/);
  }
});

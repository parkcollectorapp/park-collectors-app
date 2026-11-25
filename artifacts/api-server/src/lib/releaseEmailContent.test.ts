import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { appBucketUrl, buildReleaseEmail } from "./releaseEmailContent";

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

test("Figment email includes the $65 preorder and calculated shipping in HTML and text", () => {
  const email=buildReleaseEmail({...bucket,id:"369",name:"Figment Holiday Sweater",releaseDate:"2026-11-27"});
  for(const content of [email.html,email.text]){
    assert.match(content,/\$65 plus shipping calculated before payment/);
    assert.match(content,/not a guarantee/);
    assert.match(content,/no automatic cancellation deadline/);
    assert.match(content,/seller proceeds/);
  }
});

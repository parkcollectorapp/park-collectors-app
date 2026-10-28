import assert from "node:assert/strict";
import { after, mock, test } from "node:test";
import { once } from "node:events";
import { createServer } from "node:http";
import express, { type Request } from "express";

let accepted = false;
mock.module(new URL("../lib/collectorAccess.ts", import.meta.url).href, {
  namedExports: { currentUserId: (req: Request) => req.get("x-test-user") ?? null },
});
mock.module(new URL("../lib/memberTerms.ts", import.meta.url).href, {
  namedExports: { hasAcceptedCurrentTerms: async () => accepted },
});
const { termsAccess } = await import("./termsAccess");
const app = express();
app.use(termsAccess);
app.use((_req, res) => { res.json({ routeReached:true }); });
const server = createServer(app);
server.listen(0, "127.0.0.1");
await once(server, "listening");
after(() => new Promise<void>((resolve,reject) => server.close(error => error ? reject(error) : resolve())));
const origin = `http://127.0.0.1:${(server.address() as {port:number}).port}`;

test("API blocks unsigned members including owners across member features; legal/profile/payment status routes remain reachable", async () => {
  for (const path of ["/collectors/buckets","/collectors/shelf","/collectors/messages/conversations",
    "/collectors/listings","/collectors/admin/designs","/storage/public-objects/bucket-photos/1.jpg",
    "/marketplace/orders","/membership/checkout"]) {
    accepted = false;
    const blocked = await fetch(origin+path, {headers:{"x-test-user":"owner-fixture"}});
    assert.equal(blocked.status,403,path);
    assert.equal(((await blocked.json()) as {code: string}).code,"TERMS_ACCEPTANCE_REQUIRED");
    accepted = true;
    assert.equal((await fetch(origin+path,{headers:{"x-test-user":"owner-fixture"}})).status,200,path);
  }
  accepted = false;
  for (const path of ["/collectors/terms","/collectors/terms/arbitration-opt-out","/collectors/me",
    "/membership/me","/membership/status","/healthz","/stripe/webhook"]) {
    assert.equal((await fetch(origin+path,{headers:{"x-test-user":"fixture"}})).status,200,path);
  }
});

import assert from 'node:assert/strict';
import { once } from 'node:events';
import { randomUUID } from 'node:crypto';
import { after, before, mock, test } from 'node:test';
import { createServer } from 'node:http';
import express, { type Request } from 'express';
import { pool as realPool } from '@workspace/db';
import { referenceCatalogItems } from '@workspace/api-zod/reference-catalog';

const client = await realPool.connect();
mock.module('@workspace/db', { namedExports: { pool: { query: (text: string, values?: unknown[]) => client.query(text, values) } } });
mock.module(new URL('../lib/collectorAccess.ts', import.meta.url).href, {
  namedExports: {
    currentUserId: (req: Request) => req.get('x-test-user') ?? null,
    isAdminEmail: () => false,
  },
});
const { default: router } = await import('./referenceCollections');
const app = express();
app.use(express.json(), router);
const server = createServer(app);
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const address = server.address() as { port: number };
const url = `http://127.0.0.1:${address.port}`;
const a = `ref-test-${randomUUID()}`;
const b = `ref-test-${randomUUID()}`;
const item = referenceCatalogItems.find(item => item.category === 'pins')!;
async function request(path: string, member: string | null = a, method = 'GET', body?: unknown) {
  return fetch(`${url}${path}`, {
    method, headers: { 'content-type': 'application/json', ...(member ? { 'x-test-user': member } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
before(async () => {
  // Uncommitted fixtures: no real profile edited, no enrollment numbers consumed.
  await client.query('BEGIN');
  for (const id of [a, b]) {
    await client.query(`INSERT INTO collector_profiles(id,name,email,phone,group_confirmed,share_collection,member_type)
      VALUES($1,'Reference test',$2,'',true,true,'Collector')`, [id, `${id}@example.com`]);
  }
});
after(async () => {
  await client.query('ROLLBACK');
  client.release();
  server.close();
  await once(server, 'close');
  await realPool.end();
});

test('denies logged-out and incomplete-profile callers', async () => {
  for(const [path,method] of [[`/collectors/members/${a}/reference-wishlist`,'GET'],[`/collectors/members/${a}/wishlist-sale`,'POST']]){
    assert.equal((await request(path,null,method)).status,401);
    assert.equal((await request(path,'missing-profile',method)).status,403);
  }
  assert.equal((await request('/collectors/reference-collection', null)).status, 401);
  assert.equal((await request('/collectors/reference-collection', 'missing-profile')).status, 403);
  assert.equal((await request('/collectors/reference-wishlist', null)).status, 401);
  assert.equal((await request('/collectors/reference-wishlist', 'missing-profile')).status, 403);
});

test('member reference wishlist visibility is independent of collection sharing and rejects private or incomplete targets',async()=>{
  await client.query("UPDATE collector_profiles SET wishlist_private=false,share_collection=false WHERE id=$1",[a]);
  await request(`/collectors/reference-wishlist/${item.id}`,a,'PUT',{wishlisted:true});
  const path=`/collectors/members/${a}/reference-wishlist`;
  const visible=await request(path,b);
  assert.equal(visible.status,200);
  assert.ok((await visible.json() as {itemId:string}[]).some(entry=>entry.itemId===item.id));
  await client.query("UPDATE collector_profiles SET wishlist_private=true WHERE id=$1",[a]);
  assert.equal((await request(path,b)).status,403);
  assert.equal((await request(path,a)).status,200,"member can still read their own private wishlist");
  await client.query("UPDATE collector_profiles SET group_confirmed=false WHERE id=$1",[a]);
  assert.equal((await request(path,b)).status,404);
  await client.query("UPDATE collector_profiles SET group_confirmed=true,wishlist_private=false,share_collection=true WHERE id=$1",[a]);
  await request(`/collectors/reference-wishlist/${item.id}`,a,'PUT',{wishlisted:false});
});
test('pin wish list persists independently of ownership and isolates members', async () => {
  const path = `/collectors/reference-wishlist/${item.id}`;
  for (let i = 0; i < 2; i++) {
    const response = await request(path, a, 'PUT', { wishlisted: true });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { itemId: item.id, category: 'pins', wishlisted: true });
  }
  assert.deepEqual(await (await request('/collectors/reference-wishlist')).json(), [
    { itemId: item.id, category: 'pins', wishlisted: true },
  ]);
  assert.deepEqual(await (await request('/collectors/reference-wishlist', b)).json(), []);
  await request(path, b, 'PUT', { wishlisted: false });
  assert.equal((await (await request('/collectors/reference-wishlist')).json() as unknown[]).length, 1);
  const collectionPath = `/collectors/reference-collection/${item.id}`;
  await request(collectionPath, a, 'PUT', { owned: true });
  assert.equal((await (await request('/collectors/reference-wishlist')).json() as unknown[]).length, 1);
  await request(path, a, 'PUT', { wishlisted: false });
  assert.deepEqual(await (await request('/collectors/reference-wishlist')).json(), []);
  assert.equal((await (await request('/collectors/reference-collection')).json() as unknown[]).length, 1);
  await request(collectionPath, a, 'PUT', { owned: false });
  assert.equal((await request(path, a, 'PUT', { wishlisted: 'true' })).status, 400);
  assert.equal((await request('/collectors/reference-wishlist/not-a-pin', a, 'PUT', { wishlisted: true })).status, 404);
});
test('saves a real item, persists readback, deduplicates and isolates members', async () => {
  const path = `/collectors/reference-collection/${item.id}`;
  for (let i = 0; i < 2; i++) {
    const r = await request(path, a, 'PUT', { owned: true });
    assert.equal(r.status, 200);
    assert.deepEqual(await r.json(), { itemId: item.id, category: 'pins', owned: true });
  }
  assert.deepEqual(await (await request('/collectors/reference-collection')).json(), [{ itemId: item.id, category: 'pins', owned: true }]);
  assert.deepEqual(await (await request('/collectors/reference-collection', b)).json(), []);
  // Another member's remove action cannot remove A's item.
  await request(path, b, 'PUT', { owned: false });
  const ownRows = await (await request('/collectors/reference-collection')).json();
  assert.ok(Array.isArray(ownRows));
  assert.equal(ownRows.length, 1);
});
test('rejects invalid IDs and malformed states without touching saved ownership', async () => {
  assert.equal((await request('/collectors/reference-collection/nonexistent', a, 'PUT', { owned: true })).status, 404);
  assert.equal((await request(`/collectors/reference-collection/${item.id}`, a, 'PUT', { owned: 'true' })).status, 400);
});
test('member reads respect collection privacy, own access, and reseller restriction', async () => {
  const path = `/collectors/members/${a}/reference-collection`;
  assert.equal((await request(path, b)).status, 200);
  await client.query('UPDATE collector_profiles SET share_collection=false WHERE id=$1', [a]);
  assert.equal((await request(path, b)).status, 403);
  assert.equal((await request(path, a)).status, 200);
  await client.query('UPDATE collector_profiles SET share_collection=true WHERE id=$1', [a]);
  await client.query("UPDATE collector_profiles SET member_type='Disney Shopper' WHERE id=$1", [b]);
  assert.equal((await request(path, b)).status, 403);
});
test('removes only the requested own item and works for every reference category', async () => {
  for (const category of ['pins', 'sippers', 'loungefly', 'ears', 'medallions', 'ice-cream-buckets']) {
    const target = referenceCatalogItems.find(item => item.category === category)!;
    const wishPath = `/collectors/reference-wishlist/${target.id}`;
    assert.equal((await request(wishPath, a, 'PUT', { wishlisted: true })).status, 200);
    assert.ok((await (await request('/collectors/reference-wishlist')).json() as { itemId: string }[]).some(entry => entry.itemId === target.id));
    assert.deepEqual(await (await request('/collectors/reference-wishlist', b)).json(), []);
    assert.equal((await request(wishPath, a, 'PUT', { wishlisted: false })).status, 200);
    const path = `/collectors/reference-collection/${target.id}`;
    assert.equal((await request(path, a, 'PUT', { owned: true })).status, 200);
    assert.equal((await request(path, a, 'PUT', { owned: false })).status, 200);
  }
  assert.deepEqual(await (await request('/collectors/reference-collection')).json(), []);
});

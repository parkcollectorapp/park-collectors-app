import { Router } from 'express';
import { pool } from '@workspace/db';
import { SetReferenceCollectionItemBody, SetReferenceWishlistItemBody, ShareWishlistSaleBody } from '@workspace/api-zod';
import { referenceItemById } from '@workspace/api-zod/reference-catalog';
import { currentUserId } from '../lib/collectorAccess';
import { shareWishlistListing } from '../lib/wishlistSales';
import { ChatError } from '../lib/memberMessaging';
import { kickMemberNotifications } from '../lib/memberNotifications';

const router = Router();
const referenceCategories = new Set(['sippers', 'pins', 'loungefly', 'ears', 'medallions', 'ice-cream-buckets']);

async function itemCategory(itemId: string): Promise<string | null> {
  const staticItem = referenceItemById.get(itemId);
  if (staticItem) return staticItem.category;
  const { rows: [addition] } = await pool.query<{ category: string }>(
    'SELECT category FROM reference_catalog_additions WHERE id=$1',
    [itemId],
  );
  return addition && referenceCategories.has(addition.category) ? addition.category : null;
}

// The app mounts these routes behind sign-in, collector-profile, and terms checks.
router.use(['/collectors/reference-collection', '/collectors/reference-wishlist', '/collectors/members/:memberId/reference-collection',
  '/collectors/members/:memberId/reference-wishlist','/collectors/members/:memberId/wishlist-sale'], async (req, res, next) => {
  if (res.headersSent) return;
  res.setHeader('Cache-Control', 'private, no-store');
  const memberId = currentUserId(req);
  if (!memberId) { res.status(401).json({ error: 'Sign in is required.' }); return; }
  const { rows: [profile] } = await pool.query('SELECT id FROM collector_profiles WHERE id=$1 AND group_confirmed=true', [memberId]);
  if (!profile) { res.status(403).json({ error: 'Complete your collector profile first.' }); return; }
  next();
});

router.get('/collectors/members/:memberId/reference-wishlist',async(req,res)=>{
  const memberId=String(req.params.memberId);
  const {rows:[profile]}=await pool.query('SELECT wishlist_private FROM collector_profiles WHERE id=$1 AND group_confirmed=true',[memberId]);
  if(!profile) {res.status(404).json({error:'Member not found.'});return;}
  if(profile.wishlist_private && currentUserId(req)!==memberId) {res.status(403).json({error:'This wishlist is private.'});return;}
  const {rows}=await pool.query(`SELECT item_id AS "itemId",category,true AS wishlisted FROM reference_wishlists
    WHERE member_id=$1 ORDER BY added_at,item_id`,[memberId]);
  res.json(rows);
});

router.post('/collectors/members/:memberId/wishlist-sale',async(req,res,next)=>{
  const parsed=ShareWishlistSaleBody.safeParse(req.body);
  if(!parsed.success) {res.status(400).json({error:'Choose a valid listing and wishlist item.'});return;}
  const client=await pool.connect();
  try {
    const result=await shareWishlistListing(client,currentUserId(req)!,String(req.params.memberId),parsed.data);
    kickMemberNotifications();
    res.json(result);
  } catch(error) {
    if(error instanceof ChatError) res.status(error.status).json({error:error.message}); else next(error);
  } finally {client.release();}
});

router.get('/collectors/reference-wishlist', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT item_id AS "itemId", category, true AS wishlisted FROM reference_wishlists
     WHERE member_id=$1 ORDER BY added_at,item_id`, [currentUserId(req)],
  );
  res.json(rows);
});

router.put('/collectors/reference-wishlist/:itemId', async (req, res) => {
  const parsed = SetReferenceWishlistItemBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Choose a valid wish list state.' }); return; }
  const itemId = String(req.params.itemId);
  const category = await itemCategory(itemId);
  if (!category) { res.status(404).json({ error: 'Catalog item not found.' }); return; }
  const memberId = currentUserId(req)!;
  if (parsed.data.wishlisted) {
    await pool.query(
      `INSERT INTO reference_wishlists(member_id,item_id,category)
       SELECT id,$2,$3 FROM collector_profiles WHERE id=$1 AND group_confirmed=true
      ON CONFLICT(member_id,item_id) DO NOTHING`, [memberId, itemId, category],
    );
  } else {
    await pool.query('DELETE FROM reference_wishlists WHERE member_id=$1 AND item_id=$2', [memberId, itemId]);
  }
  res.json({ itemId, category, wishlisted: parsed.data.wishlisted });
});

router.get('/collectors/reference-collection', async (req, res) => {
  const { rows } = await pool.query(
    `SELECT item_id AS "itemId", category, true AS owned FROM reference_collections
     WHERE member_id=$1 ORDER BY added_at,item_id`, [currentUserId(req)],
  );
  res.json(rows);
});

router.put('/collectors/reference-collection/:itemId', async (req, res) => {
  const parsed = SetReferenceCollectionItemBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Choose a valid collection state.' }); return; }
  const itemId = String(req.params.itemId);
  const category = await itemCategory(itemId);
  if (!category) { res.status(404).json({ error: 'Catalog item not found.' }); return; }
  const memberId = currentUserId(req)!;
  // Never accept a member ID or category from the browser.
  if (parsed.data.owned) {
    await pool.query(
      `INSERT INTO reference_collections(member_id,item_id,category)
       SELECT id,$2,$3 FROM collector_profiles WHERE id=$1 AND group_confirmed=true
       ON CONFLICT(member_id,item_id) DO NOTHING`,
      [memberId, itemId, category],
    );
  } else {
    await pool.query('DELETE FROM reference_collections WHERE member_id=$1 AND item_id=$2', [memberId, itemId]);
  }
  res.json({ itemId, category, owned: parsed.data.owned });
});

router.get('/collectors/members/:memberId/reference-collection', async (req, res) => {
  const memberId = String(req.params.memberId);
  const viewerId = currentUserId(req)!;
  const { rows: [member] } = await pool.query(
    'SELECT share_collection FROM collector_profiles WHERE id=$1 AND group_confirmed=true', [memberId],
  );
  if (!member) { res.status(404).json({ error: 'Member not found.' }); return; }
  if (memberId !== viewerId) {
    const { rows: [viewer] } = await pool.query('SELECT member_type FROM collector_profiles WHERE id=$1', [viewerId]);
    if (!member.share_collection || !viewer || viewer.member_type === 'Disney Shopper' || viewer.member_type === 'Reseller') {
      res.status(403).json({ error: 'This collection is not shared with you.' }); return;
    }
  }
  const { rows } = await pool.query(
    `SELECT item_id AS "itemId", category, true AS owned FROM reference_collections
     WHERE member_id=$1 ORDER BY added_at,item_id`, [memberId],
  );
  res.json(rows);
});

export default router;

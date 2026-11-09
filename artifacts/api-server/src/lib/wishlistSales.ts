import type { NotificationSql } from "./memberNotificationTransport";
import { ChatError, MemberMessaging } from "./memberMessaging";
import { wishlistListingStillRelevant } from "./wishlistListingAlerts";

export async function shareWishlistListing(sql: NotificationSql, seller: string, member: string,
  input: {listingId:string;kind:"bucket"|"reference";itemId:string}) {
  if (seller===member) throw new ChatError("Choose another member's shared wishlist.");
  const {rows:[profile]}=await sql.query(
    "SELECT id FROM collector_profiles WHERE id=$1 AND group_confirmed=true AND wishlist_private=false",[member]);
  if (!profile) throw new ChatError("This wishlist is not available for sharing.",403);
  const {rows:[listing]}=await sql.query(`SELECT l.* FROM listings l WHERE l.id::text=$1 AND l.member_id=$2
    AND (($3='reference' AND l.reference_item_id=$4)
      OR ($3='bucket' AND l.product_category='bucket' AND
        COALESCE((SELECT canonical_id FROM catalog_design_members WHERE release_id=l.bucket_id),l.bucket_id)
        =COALESCE((SELECT canonical_id FROM catalog_design_members WHERE release_id=$4),$4)))`,
    [input.listingId,seller,input.kind,input.itemId]);
  if (!listing || !await wishlistListingStillRelevant(sql,input.listingId,member)) {
    throw new ChatError("Choose your own matching, approved, in-stock Marketplace listing. The item must still be on this member's wishlist.");
  }
  const chat=new MemberMessaging(sql);
  const conversation=await chat.start(seller,member);
  await chat.send(seller,conversation.id,
    `I have an item from your wishlist for sale in our Marketplace. You can view it and buy through the app:\n/listings/${input.listingId}`,
    `wishlist-sale:${input.listingId}:${member}`);
  return {conversationId:conversation.id};
}

# Member reference collections

Catalog item data is shared between the frontend and server through the `@workspace/api-zod/reference-catalog` export. The existing verified JSON datasets have moved there without changing their contents. Stable catalog IDs, not titles, identify items.

The additive `reference_collections` table stores `member_id`, `item_id`, `category`, and `added_at`. The composite primary key prevents duplicate ownership; a cascading profile foreign key removes saved references if a profile is deleted. Category is taken from the server's catalog registry, never trusted from client input. Removing an item affects only the signed-in member's row.

Bucket ownership stays in its existing table and is not migrated or modified. Reference catalog additions are not marketplace listings, bucket rankings, or release-email events.

All endpoints sit behind the existing terms and paid-membership/profile guards. Member collection reads respect the existing collection-sharing toggle; reseller accounts cannot read someone else's collection. Wishlist/contact settings do not grant collection access. Responses are private/no-store.

Deployment requires approval of the additive `reference_collections` table schema. Existing bucket data, photos, and pricing are unchanged. No publishing is performed by this build.

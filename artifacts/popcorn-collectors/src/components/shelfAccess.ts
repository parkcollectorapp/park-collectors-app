type ShelfMember = { id: string; shareCollection: boolean; wishlistPrivate?: boolean };
export function canViewCollection(member: ShelfMember, viewerId?: string | null) {
  return !!viewerId && (member.shareCollection || viewerId === member.id);
}
export function canViewWishlist(member: ShelfMember, viewerId?: string | null) {
  return !!viewerId && (!member.wishlistPrivate || viewerId === member.id);
}
export function canViewShelf(member: ShelfMember, viewerId?: string | null) {
  return canViewCollection(member, viewerId) || canViewWishlist(member, viewerId);
}

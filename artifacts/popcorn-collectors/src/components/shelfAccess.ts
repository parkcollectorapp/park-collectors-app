export function canViewShelf(member: { id: string; shareCollection: boolean }, viewerId?: string | null) {
  return member.shareCollection || (!!viewerId && viewerId === member.id);
}

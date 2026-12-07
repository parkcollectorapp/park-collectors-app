export function marketplaceListingSource(isSignedIn: boolean, hasSharedBundle: boolean): 'public' | 'member' {
  return !isSignedIn || hasSharedBundle ? 'public' : 'member';
}

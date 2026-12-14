import { SignInButton } from '@clerk/react';
import { Link } from 'wouter';

export function bucketSalePath(bucketId: string) {
  return `/listings?bucketId=${encodeURIComponent(bucketId)}`;
}

export function BucketMarketplaceEntry({ bucketId, signedIn, inline = false }: { bucketId: string; signedIn: boolean; inline?: boolean }) {
  return <CatalogMarketplaceEntry path={bucketSalePath(bucketId)} signedIn={signedIn} inline={inline} />;
}

export function CatalogMarketplaceEntry({ path, signedIn = true, inline = false }: { path: string; signedIn?: boolean; inline?: boolean }) {
  const action = signedIn
    ? <Link href={path} className="button-gold">List in our Marketplace</Link>
    : <SignInButton mode="modal" forceRedirectUrl={`${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`}>
      <button type="button" className="button-gold">List in our Marketplace</button>
    </SignInButton>;
  return inline
    ? action
    : <section className="market-value-panel surface" aria-label="Sell this item" style={{ width: '100%' }}>
      <p>Do you have one of these for sale?</p>
      {action}
    </section>;
}

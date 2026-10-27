import { SignInButton } from '@clerk/react';
import { Link } from 'wouter';

export function bucketSalePath(bucketId: string) {
  return `/listings?bucketId=${encodeURIComponent(bucketId)}`;
}

export function BucketMarketplaceEntry({ bucketId, signedIn }: { bucketId: string; signedIn: boolean }) {
  const path = bucketSalePath(bucketId);
  return <section className="market-value-panel surface" aria-labelledby="sell-bucket-title">
    <div className="eyebrow">THE COLLECTOR EXCHANGE</div>
    <h2 className="story" id="sell-bucket-title">Sell this bucket</h2>
    <p>Start a listing with this bucket already selected. Set your condition, item price, ship-from ZIP, and details.</p>
    <p>Sellers pay $5 per bucket plus 2.99% + $0.30 processing per sale. Buyers pay the item price plus shipping calculated at checkout.</p>
    {signedIn
      ? <Link href={path} className="button-gold">List for Sale in the Marketplace</Link>
      : <SignInButton mode="modal" forceRedirectUrl={`${import.meta.env.BASE_URL.replace(/\/$/, '')}${path}`}>
        <button type="button" className="button-gold">List for Sale in the Marketplace</button>
      </SignInButton>}
  </section>;
}

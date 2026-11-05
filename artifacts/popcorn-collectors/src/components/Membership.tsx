import type { ReactNode } from 'react';
import type { MyMembership } from '@/hooks/use-membership';
import '../membership.css';

// Retain exports used by member cards without displaying obsolete offer badges.
export function FoundingBadge(_props: { show: boolean; compact?: boolean }) { return null; }

export function FoundingSpotsPromo({ variant = 'landing' }: { variant?: 'landing' | 'signup' }) {
  return <aside className={`founding-promo surface founding-promo-${variant}`}>
    <div className="eyebrow">FREE MEMBERSHIP FOR EVERYONE</div>
    <p className="founding-promo-line story">Join The Park Collectors App for free</p>
    <p className="founding-promo-note">No subscription, trial, or credit card required. Seller fees apply only when you sell in the marketplace.</p>
  </aside>;
}

// Sign-in, collector profile, Facebook-group confirmation and terms gates remain
// in their existing parents. There is no longer a paid membership gate.
export function MembershipCheck({ children }: { children: ReactNode }) {
  return <>{children}</>;
}

export function ManageMembershipActions(_props: { membership: MyMembership; allowPlanCheckout?: boolean }) {
  return null;
}

export function AccountMembership() {
  return <section className="membership-card surface" data-testid="panel-free-membership">
    <div className="eyebrow">MEMBERSHIP</div>
    <h2 className="story">Free for everyone</h2>
    <p>No subscription, expiration date, or membership payment. Marketplace seller fees still apply when you sell an item.</p>
  </section>;
}

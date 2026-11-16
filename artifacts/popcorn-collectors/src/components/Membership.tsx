import '../membership.css';

export function FreeAccessNote() {
  return <p className="lp-counter free-access-note" data-testid="free-access-note">
    App access is free for every member. Marketplace selling fees apply only when you sell.
  </p>;
}

export function AccountMembership() {
  return <section className="membership-card surface" data-testid="panel-free-membership">
    <div className="eyebrow">MEMBERSHIP</div>
    <h2 className="story">Free for everyone</h2>
    <p>Every member has access to the app without a subscription or expiration. The only app fees are marketplace selling fees.</p>
  </section>;
}

import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { AccountMembership, MembershipCheck, FoundingBadge, FoundingSpotsPromo } from './Membership';

afterEach(cleanup);
describe('free membership', () => {
  it('does not paywall members or require Stripe before showing app content', () => {
    window.history.replaceState(null, '', '/?membership=success&session_id=cs_old');
    render(<MembershipCheck><p>Catalog content</p></MembershipCheck>);
    expect(screen.getByText('Catalog content')).toBeTruthy();
    expect(screen.queryByText(/confirming your membership/i)).toBeNull();
  });
  it('account shows free membership without checkout buttons', () => {
    const { container } = render(<AccountMembership />);
    expect(screen.getByText('Free for everyone')).toBeTruthy();
    expect(container.querySelectorAll('button')).toHaveLength(0);
    expect(container.textContent).not.toMatch(/4\.99|49\.99|126|free year/i);
  });
  it('signup promotes free access with no credit card requirement', () => {
    render(<FoundingSpotsPromo variant="signup" />);
    expect(screen.getByText(/No subscription, trial, or credit card required/)).toBeTruthy();
  });
  it('never displays historical free-year badges', () => {
    const { container } = render(<FoundingBadge show />);
    expect(container.textContent).toBe('');
  });
});

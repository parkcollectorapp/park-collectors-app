import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { AccountMembership, FreeAccessNote } from './Membership';

afterEach(cleanup);
describe('free membership', () => {
  it('account says access is free without checkout buttons', () => {
    const { container } = render(<AccountMembership />);
    expect(screen.getByText('Free for everyone')).toBeTruthy();
    expect(container.querySelectorAll('button')).toHaveLength(0);
    expect(container.textContent).toMatch(/every member has access to the app/i);
    expect(container.textContent).toMatch(/marketplace selling fees/i);
  });
  it('says free membership has no condition or expiry', () => {
    render(<FreeAccessNote />);
    expect(screen.getByTestId('free-access-note').textContent).toMatch(/free for every member/i);
    expect(screen.getByTestId('free-access-note').textContent).toMatch(/selling fees apply only when you sell/i);
  });
});

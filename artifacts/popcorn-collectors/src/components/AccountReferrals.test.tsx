import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReferralDetails, formatBillingCredit } from './AccountReferrals';
import { ReferralCodeField } from './ReferralCodeField';

vi.mock('@workspace/api-client-react', () => ({ useGetMyReferrals: vi.fn(), getGetMyReferralsQueryKey: () => ['r'] }));

const base = { eligible: true, code: 'CODE1', totalReferrals: 3, earnedMonths: 2, creditedMonths: 2, pendingCreditMonths: 0, billingCreditCents: null, syncError: false };
afterEach(() => { cleanup(); sessionStorage.clear(); });

describe('AccountReferrals', () => {
  it('explains eligibility without offering a link for non-Collectors', () => {
    render(<ReferralDetails data={{ ...base, eligible: false, code: null }} />);
    expect(screen.getByTestId('text-referral-ineligible').textContent).toContain('Collector');
    expect(screen.queryByTestId('input-referral-link')).toBeNull();
  });
  it('never presents credited months as remaining and shows unknown balance honestly', () => {
    render(<ReferralDetails data={base} />);
    expect(screen.getByTestId('text-referral-balance').textContent).toBe('Not available right now');
    const note = screen.getByTestId('text-referral-credited-explainer').textContent ?? '';
    expect(note).toContain('not how many free months you have left');
    expect(screen.queryByText(/months remaining/i)).toBeNull();
  });
  it('shows actual credit and sync errors as not credited', () => {
    render(<ReferralDetails data={{ ...base, billingCreditCents: 499, syncError: true }} />);
    expect(screen.getByTestId('text-referral-balance').textContent).toBe('$4.99');
    expect(screen.getByTestId('text-referral-sync-error').textContent).toContain('not credited');
  });
  it('falls back to manual copy when the clipboard fails', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('x')) } });
    (document as unknown as { execCommand: unknown }).execCommand = vi.fn().mockReturnValue(false);
    render(<ReferralDetails data={base} />);
    expect((screen.getByTestId('input-referral-link') as HTMLInputElement).value).toContain('?ref=CODE1');
    fireEvent.click(screen.getByTestId('button-copy-referral'));
    expect(await screen.findByTestId('text-copy-fallback')).toBeTruthy();
  });
  it('formats zero credit as a real amount', () => { expect(formatBillingCredit(0)).toBe('$0.00'); });
});

describe('ReferralCodeField', () => {
  it('prefills a captured code and persists edits/removal', () => {
    sessionStorage.setItem('collector-referral-code', 'FRIEND');
    render(<ReferralCodeField />);
    const input = screen.getByTestId('input-referral-code') as HTMLInputElement;
    expect(input.value).toBe('FRIEND');
    fireEvent.change(input, { target: { value: 'NEW' } });
    expect(sessionStorage.getItem('collector-referral-code')).toBe('NEW');
    fireEvent.click(screen.getByTestId('button-remove-referral'));
    expect(sessionStorage.getItem('collector-referral-code')).toBeNull();
  });
});

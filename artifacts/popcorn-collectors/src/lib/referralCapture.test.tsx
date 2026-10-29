import { beforeEach, describe, expect, it, vi } from 'vitest';
import { captureReferralFromSearch, clearReferralCode, copyToClipboard, readReferralCode, referralShareLink, writeReferralCode } from './referralCapture';

describe('referral capture', () => {
  beforeEach(() => sessionStorage.clear());
  it('captures ?ref= on first touch and keeps the first code', () => {
    expect(captureReferralFromSearch('?ref=ABC123')).toBe('ABC123');
    expect(captureReferralFromSearch('?ref=OTHER')).toBe('ABC123');
    expect(readReferralCode()).toBe('ABC123');
  });
  it('ignores launches without a code and allows edit/removal', () => {
    expect(captureReferralFromSearch('?x=1')).toBe('');
    writeReferralCode('  edited ');
    expect(readReferralCode()).toBe('edited');
    writeReferralCode('');
    expect(readReferralCode()).toBe('');
  });
  it('caps codes at 40 characters and clears explicitly', () => {
    captureReferralFromSearch('?ref=' + 'a'.repeat(60));
    expect(readReferralCode()).toHaveLength(40);
    clearReferralCode();
    expect(readReferralCode()).toBe('');
  });
  it('builds a root share link with the base path', () => {
    expect(referralShareLink('https://x.app', '/app/', 'C D')).toBe('https://x.app/app/?ref=C%20D');
    expect(referralShareLink('https://x.app', '', 'Z')).toBe('https://x.app/?ref=Z');
  });
  it('reports clipboard failure so a manual fallback can show', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockRejectedValue(new Error('no')) } });
    (document as unknown as { execCommand: unknown }).execCommand = vi.fn().mockReturnValue(false);
    expect(await copyToClipboard('x')).toBe(false);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: vi.fn().mockResolvedValue(undefined) } });
    expect(await copyToClipboard('x')).toBe(true);
  });
});

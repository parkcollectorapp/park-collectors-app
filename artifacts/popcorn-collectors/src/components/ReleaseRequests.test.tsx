import { describe, expect, it, beforeEach } from 'vitest';
import type { ReleaseRequestOffer } from '@workspace/api-client-react';
import { activeOfferMap, attemptKey, centsText, loadAttempt, readAttempt, startAttempt } from './ReleaseRequests';

const offer = (o: Partial<ReleaseRequestOffer> = {}): ReleaseRequestOffer => ({
  id: 'o1', version: 'v1', category: 'pins', itemId: 'pin-1', title: 'Pin', itemCents: 2450, shippingCents: 675, active: true, ...o,
});

describe('release requests', () => {
  beforeEach(() => sessionStorage.clear());
  it('only maps active offers by exact category and item', () => {
    const map = activeOfferMap({ isOwner: false, isShopper: false, requests: [], offers: [offer(), offer({ id: 'o2', itemId: 'pin-2', active: false })] });
    expect(map.get('pins:pin-1')?.id).toBe('o1');
    expect(map.has('pins:pin-2')).toBe(false);
  });
  it('reuses the same request id across retries', () => {
    const a = loadAttempt('m1', offer());
    expect(loadAttempt('m1', offer()).requestId).toBe(a.requestId);
  });
  it('keeps the prior id when the price version changes (no silent new purchase)', () => {
    const a = loadAttempt('m1', offer());
    const b = loadAttempt('m1', offer({ version: 'v2' }));
    expect(b.requestId).toBe(a.requestId);
    expect(b.offerVersion).toBe('v1');
  });
  it('scopes attempts by member', () => {
    const a = loadAttempt('m1', offer());
    expect(readAttempt('m2', 'o1')).toBeNull();
    expect(loadAttempt('m2', offer()).requestId).not.toBe(a.requestId);
    expect(sessionStorage.getItem(attemptKey('m1', 'o1'))).toContain(a.requestId);
  });
  it('only an explicit start creates a new id, and never stores an address', () => {
    const a = loadAttempt('m1', offer());
    const b = startAttempt('m1', offer());
    expect(b.requestId).not.toBe(a.requestId);
    const raw = sessionStorage.getItem(attemptKey('m1', 'o1'))!;
    expect(Object.keys(JSON.parse(raw)).sort()).toEqual(['offerId', 'offerVersion', 'requestId']);
  });
  it('formats cents', () => { expect(centsText(3125)).toBe('$31.25'); });
});

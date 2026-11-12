import { render, screen, cleanup } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ReleaseRequestProvider, RequestReleaseButton } from './ReleaseRequests';
import { CHRISTMAS_TRUCK_REQUEST, isCalculatedRelease, releaseShippingNotBefore } from '@workspace/api-zod/marketplace-policy';

vi.mock('@workspace/api-client-react', () => ({
  getGetReleaseRequestsQueryKey: () => ['/requests'],
  useGetReleaseRequests: () => ({ data: { isOwner: false, isShopper: false, requests: [], offers: [{
    id: CHRISTMAS_TRUCK_REQUEST.offerId, version: CHRISTMAS_TRUCK_REQUEST.version,
    category: 'bucket', itemId: '310', title: CHRISTMAS_TRUCK_REQUEST.title,
    itemCents: 5500, shippingCents: 0, active: true,
  }] }, isError: false }),
}));
afterEach(cleanup);
it('links Buy now to the active $55 truck request and discloses additional calculated shipping', () => {
  render(<ReleaseRequestProvider memberId="buyer"><RequestReleaseButton category="bucket" itemId="310" name="Holiday Christmas Tree Truck" buyNow /></ReleaseRequestProvider>);
  const button = screen.getByRole('link', { name: /Buy now, Holiday Christmas Tree Truck, \$55.00 plus calculated shipping/ });
  expect(button.getAttribute('href')).toBe(`/release-requests?offer=${CHRISTMAS_TRUCK_REQUEST.offerId}`);
  expect(button.textContent).toContain('Buy now · $55.00 + shipping');
  expect(isCalculatedRelease('bucket','310')).toBe(true);
  expect(releaseShippingNotBefore('bucket','310')).toBeNull();
  expect(releaseShippingNotBefore('bucket','369')).toBe('2026-11-27');
});

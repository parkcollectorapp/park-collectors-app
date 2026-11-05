import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { LandingPage } from './LandingPage';

const status = vi.hoisted(() => ({ data: undefined as { catalogCount: number } | undefined }));
vi.mock('@/hooks/use-membership', () => ({ useMembershipStatus: () => status }));
beforeEach(() => { status.data = { catalogCount: 360 }; });
afterEach(cleanup);

describe('free landing page', () => {
  it('keeps all six sections and existing signup links, without paid plans', () => {
    const { container } = render(<LandingPage />);
    expect(container.querySelectorAll('section')).toHaveLength(6);
    for (const position of ['hero', 'pricing', 'final']) {
      expect(screen.getByTestId(`link-join-${position}`).getAttribute('href')).toBe('/sign-up');
      expect(screen.getByTestId(`link-join-${position}`).textContent).toContain('Join for free');
      expect(screen.getByTestId(`text-spots-${position}`).textContent).toContain('Free for everyone');
    }
    expect(container.textContent).not.toMatch(/4\.99|49\.99|\$126|first 50|free.year|10.day/i);
    expect(screen.getByText('Seller fees only')).toBeTruthy();
    expect(container.querySelector('a[href="/privacy"]')).toBeTruthy();
  });
  it('still displays live catalog counts and free membership in page metadata', () => {
    const view = render(<LandingPage />);
    expect(screen.getByText(/All 360 premium buckets/)).toBeTruthy();
    status.data = { catalogCount: 361 };
    view.rerender(<LandingPage />);
    expect(screen.getByText(/All 361 premium buckets/)).toBeTruthy();
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toContain('Free membership for everyone');
  });
  it('keeps free signup available even if membership status cannot load', () => {
    status.data = undefined;
    render(<LandingPage />);
    expect(screen.getByTestId('link-join-hero').textContent).toContain('Join for free');
    expect(screen.getByTestId('text-spots-hero').textContent).toContain('Free for everyone');
  });
});

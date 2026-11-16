import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { LandingPage } from './LandingPage';

afterEach(cleanup);

describe('free landing page', () => {
  it('keeps all six sections and existing signup links, without paid plans', () => {
    const { container } = render(<LandingPage />);
    expect(container.querySelectorAll('section')).toHaveLength(6);
    for (const position of ['hero', 'pricing', 'final']) {
      expect(screen.getByTestId(`link-join-${position}`).getAttribute('href')).toBe('/sign-up');
      expect(screen.getByTestId(`link-join-${position}`).textContent).toContain('Join for free');
      expect(screen.getAllByTestId('free-access-note')[0].textContent).toMatch(/free for every member/i);
    }
    expect(container.textContent).not.toMatch(/4\.99|49\.99|\$126|first 50|free.year|10.day/i);
    expect(screen.getByText('Seller fees only')).toBeTruthy();
    expect(container.querySelector('a[href="/privacy"]')).toBeTruthy();
  });
  it('describes app access as free and marketplace fees as seller-only', () => {
    render(<LandingPage />);
    expect(screen.getByTestId('link-join-hero').textContent).toContain('Join for free');
    expect(screen.getByText(/Every member can use the app for free/i)).toBeTruthy();
    expect(document.querySelector('meta[name="description"]')?.getAttribute('content')).toContain('App access is free for every member');
  });
});

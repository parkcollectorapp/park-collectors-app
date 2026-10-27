import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { ContactSection } from './ContactSection';

afterEach(cleanup);

describe('Contact Builder', () => {
  it('invites feedback under the new heading', () => {
    render(<ContactSection />);
    expect(screen.getByRole('heading', { name: 'Contact Builder' })).toBeTruthy();
    expect(screen.queryByText('CONTACT JEREMY')).toBeNull();
    expect(screen.getByText(/This app is in constant development/).textContent).toBe(
      "This app is in constant development. We're always looking for suggestions or ways to improve. Your feedback is important in this process. Please share with us any comments or suggestions.",
    );
  });

  it('preserves the existing phone, email and website contact options', () => {
    render(<ContactSection />);
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(3);
    expect(links.map(link => link.getAttribute('href'))).toEqual([
      'tel:+14705318411', 'mailto:herewegotravel23@gmail.com', 'https://herewegovacations.com',
    ]);
  });
});

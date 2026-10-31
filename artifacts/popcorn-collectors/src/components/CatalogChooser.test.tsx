import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CatalogChooser, CatalogCategoryPage } from './CatalogChooser';

vi.mock('wouter', () => ({
  Link: ({ href, children, className, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) =>
    <a href={href} className={className} {...props}>{children}</a>,
}));

afterEach(cleanup);

describe('catalog chooser', () => {
  it('offers the five requested catalogs with the correct destinations', () => {
    render(<CatalogChooser />);
    expect(screen.getByRole('heading', { name: 'Choose a catalog' })).toBeTruthy();
    for (const [key, href, label] of [
      ['buckets', '/catalog/buckets', 'Buckets'],
      ['pins', '/catalog/pins', 'Pins'],
      ['loungefly', '/catalog/loungefly', 'Loungefly'],
      ['ears', '/catalog/ears', 'Ears'],
      ['medallions', '/catalog/medallions', 'Medallions'],
    ]) {
      expect(screen.getByTestId(`link-catalog-${key}`).getAttribute('href')).toBe(href);
      expect(screen.getByTestId(`link-catalog-${key}`).textContent).toContain(label);
    }
  });

  it('keeps separate reference catalogs honest when no verified entries exist', () => {
    render(<CatalogCategoryPage category="pins" />);
    expect(screen.getByRole('heading', { name: 'Pins' })).toBeTruthy();
    expect(screen.getByText(/No verified pins catalog entries have been added yet/)).toBeTruthy();
    expect(screen.getByText('No sample products are being shown.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'All catalogs' }).getAttribute('href')).toBe('/catalog');
  });
});

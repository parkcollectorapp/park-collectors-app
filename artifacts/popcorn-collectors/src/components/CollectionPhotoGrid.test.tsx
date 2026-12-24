import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CollectionPhotoGrid } from './CollectionPhotoGrid';

vi.mock('wouter', () => ({
  Link: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) =>
    <a href={href} {...props}>{children}</a>,
}));

afterEach(cleanup);

describe('collection photo grid', () => {
  it('renders a photo-only accessible tile that links to its detail page', () => {
    render(<CollectionPhotoGrid
      testPrefix="buckets"
      items={[{ id: 'bucket-1', name: 'Mickey Holiday Bucket', imageUrl: '/bucket.jpg', href: '/bucket/bucket-1' }]}
    />);
    const link = screen.getByTestId('link-buckets-bucket-1');
    const image = screen.getByTestId('img-buckets-bucket-1');

    expect(link.getAttribute('href')).toBe('/bucket/bucket-1');
    expect(link.getAttribute('aria-label')).toBe('View details for Mickey Holiday Bucket');
    expect(image.getAttribute('alt')).toBe('Mickey Holiday Bucket');
    expect(image.className).toBe('collection-photo-image');
    expect(link.textContent).toBe('');
    expect(screen.getByTestId('grid-buckets').className).toBe('collection-photo-grid');
  });

  it('uses the same linked photo placeholder when the photo is missing or fails to load', () => {
    const { rerender } = render(<CollectionPhotoGrid
      testPrefix="ears"
      items={[{ id: 'ear-1', name: 'Festival Ears', imageUrl: null, href: '/catalog/ears/ear-1' }]}
    />);
    let link = screen.getByTestId('link-ears-ear-1');
    expect(link.getAttribute('href')).toBe('/catalog/ears/ear-1');
    expect(link.getAttribute('aria-label')).toBe('View details for Festival Ears');
    expect(link.querySelector('img')).toBeNull();
    expect(link.querySelector('.collection-photo-placeholder')).toBeTruthy();
    expect(link.textContent).toBe('');

    rerender(<CollectionPhotoGrid
      testPrefix="ears"
      items={[{ id: 'ear-1', name: 'Festival Ears', imageUrl: '/broken.jpg', href: '/catalog/ears/ear-1' }]}
    />);
    fireEvent.error(screen.getByTestId('img-ears-ear-1'));
    link = screen.getByTestId('link-ears-ear-1');
    expect(link.getAttribute('href')).toBe('/catalog/ears/ear-1');
    expect(link.querySelector('img')).toBeNull();
    expect(link.querySelector('.collection-photo-placeholder')).toBeTruthy();
    expect(link.textContent).toBe('');
  });
});

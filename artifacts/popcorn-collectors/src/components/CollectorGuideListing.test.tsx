import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CollectorGuideListing } from './CollectorGuideListing';

describe('Collector guide listing', () => {
  it('shows the guide and opens its Amazon product listing outside marketplace checkout', () => {
    render(<CollectorGuideListing />);
    expect(screen.getByRole('heading', { name: 'Unofficial 2025 Popcorn Bucket Collectors Guide: Walt Disney World Edition' })).toBeTruthy();
    const link = screen.getByRole('link', { name: /View on Amazon/ });
    expect(link.getAttribute('href')).toBe('https://www.amazon.com/dp/B0HFBJVRXC');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(screen.getByText(/External purchase/)).toBeTruthy();
  });
});

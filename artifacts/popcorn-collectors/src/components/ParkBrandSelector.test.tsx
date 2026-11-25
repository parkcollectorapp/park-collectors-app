import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ParkBrandSelector } from './ParkBrandSelector';

afterEach(cleanup);

it('offers the named parks, all parks, and other cataloged parks for listings', () => {
  render(<ParkBrandSelector value="all" onChange={vi.fn()} includeOther label="Filter catalog by park" />);
  expect(screen.getByText('Filter catalog by park')).toBeTruthy();
  for (const brand of ['all', 'disney', 'universal', 'seaworld', 'dollywood', 'other']) {
    expect(screen.getByTestId(`button-park-brand-${brand}`)).toBeTruthy();
  }
});

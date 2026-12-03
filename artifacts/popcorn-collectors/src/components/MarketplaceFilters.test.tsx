import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MarketplaceFilters } from './MarketplaceFilters';
import { defaultMarketplaceFilters } from '@/lib/marketplaceSearch';

afterEach(cleanup);

it('offers price, condition, park, and sort controls', () => {
  const onChange = vi.fn();
  render(<MarketplaceFilters
    filters={defaultMarketplaceFilters}
    conditions={['New with tags', 'Good']}
    parks={['EPCOT', 'Magic Kingdom']}
    onChange={onChange}
    onClear={vi.fn()}
  />);

  expect(screen.getByTestId('input-marketplace-min-price')).toBeTruthy();
  expect(screen.getByTestId('input-marketplace-max-price')).toBeTruthy();
  expect(screen.getByRole('option', { name: 'EPCOT' })).toBeTruthy();
  expect(screen.getByRole('option', { name: 'Good' })).toBeTruthy();
  fireEvent.change(screen.getByTestId('select-marketplace-sort'), { target: { value: 'price-low' } });
  expect(onChange).toHaveBeenCalledWith({ sort: 'price-low' });
});

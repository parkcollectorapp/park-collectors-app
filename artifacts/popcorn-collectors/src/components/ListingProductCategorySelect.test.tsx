import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { ListingProductCategorySelect } from './ListingProductCategorySelect';

afterEach(cleanup);

  it('lets any listing seller choose from all seven marketplace categories', () => {
  const onChange = vi.fn();
  render(<ListingProductCategorySelect value="bucket" onChange={onChange} />);

  const select = screen.getByRole('combobox', { name: 'What are you listing?' });
  expect(Array.from((select as HTMLSelectElement).options).map(option => option.textContent)).toEqual([
    'Popcorn Bucket', 'Sippers', 'Pins', 'Loungefly', 'Medallions', 'Ears', 'Ice Cream Buckets',
  ]);

  fireEvent.change(select, { target: { value: 'pin' } });
  expect(onChange).toHaveBeenCalledWith('pin');
});

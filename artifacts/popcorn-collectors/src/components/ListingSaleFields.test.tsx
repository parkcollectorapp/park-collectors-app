import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import type { ListingInput } from '@workspace/api-client-react';
import { blankListingInput } from '@/lib/listingCategories';
import { ListingSaleFields } from './ListingSaleFields';

afterEach(cleanup);

function SaleFieldsHarness({ initialForm = blankListingInput() }: { initialForm?: ListingInput }) {
  const [form, setForm] = useState(initialForm);
  return <ListingSaleFields form={form} setForm={setForm} />;
}

describe('listing sale inputs', () => {
  it('starts price and quantity empty for a new listing and allows both to be cleared', () => {
    render(<SaleFieldsHarness />);

    const price = screen.getByTestId('input-price') as HTMLInputElement;
    const quantity = screen.getByTestId('input-quantity-available') as HTMLInputElement;
    expect(price.value).toBe('');
    expect(quantity.value).toBe('');

    fireEvent.change(price, { target: { value: '25.50' } });
    fireEvent.change(quantity, { target: { value: '3' } });
    fireEvent.change(price, { target: { value: '' } });
    fireEvent.change(quantity, { target: { value: '' } });

    expect(price.value).toBe('');
    expect(quantity.value).toBe('');
  });

  it('keeps saved values visible when editing a listing', () => {
    render(<SaleFieldsHarness initialForm={{ ...blankListingInput(), price: 45, quantityAvailable: 2 }} />);

    expect((screen.getByTestId('input-price') as HTMLInputElement).value).toBe('45');
    expect((screen.getByTestId('input-quantity-available') as HTMLInputElement).value).toBe('2');
  });
});

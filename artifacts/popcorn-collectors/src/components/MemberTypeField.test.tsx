import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MemberTypeField } from './MemberTypeField';

afterEach(cleanup);
it('offers only Collector and Shopper/Reseller, never an admin choice', () => {
  render(<MemberTypeField value="" onChange={vi.fn()} />);
  const choices = screen.getAllByRole('option').filter(option => !(option as HTMLOptionElement).disabled);
  expect(choices.map(choice => choice.textContent)).toEqual(['Collector', 'Shopper/Reseller']);
  expect(screen.queryByRole('option', { name: /admin/i })).toBeNull();
});
it('preserves an earlier Admirer selection without offering it to new members', () => {
  render(<MemberTypeField value="Admirer" onChange={vi.fn()} />);
  expect((screen.getByRole('combobox') as HTMLSelectElement).value).toBe('Admirer');
  expect((screen.getByRole('option', { name: /previous selection/ }) as HTMLOptionElement).disabled).toBe(true);
});

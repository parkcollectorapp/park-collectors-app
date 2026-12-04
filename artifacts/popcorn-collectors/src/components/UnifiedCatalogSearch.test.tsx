import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ComponentProps } from 'react';
import type { Bucket } from '@workspace/api-client-react';
import type { ReferenceCatalogItem } from '@/lib/referenceCatalog';
import { UnifiedCatalogSearch } from './UnifiedCatalogSearch';

vi.mock('wouter', () => ({
  Link: ({ href, children, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement>) =>
    <a href={href} {...props}>{children}</a>,
}));

const buckets = [{
  id: 'train-2026',
  name: 'Mickey Train Light-Up Bucket',
  year: 2026,
  releaseDate: null,
  destination: 'Walt Disney World',
  park: 'Magic Kingdom',
  notes: 'A working whistle',
  characters: ['Mickey Mouse'],
  seasons: [],
  festivals: [],
  imageUrl: 'https://images.test/train.jpg',
  isNew: true,
  datePrecision: 'day',
  verification: null,
  owned: false,
  releases: [],
}] as unknown as Bucket[];

const pin: ReferenceCatalogItem = {
  id: 'figment-pin-2026',
  category: 'pins',
  name: 'Figment Holiday Sweater Pin',
  year: 2026,
  resorts: ['EPCOT'],
  location: 'World Showcase',
  releaseDate: null,
  reportedOn: '2026-11-01',
  price: null,
  notes: '',
  imageUrl: 'https://images.test/figment.jpg',
  imageCredit: '',
  sourceUrl: '',
  sourceTitle: '',
};

const sipper: ReferenceCatalogItem = {
  ...pin,
  id: 'stitch-sipper',
  category: 'sippers',
  name: 'Stitch Christmas Tree Sipper',
  year: 2025,
  resorts: ['Universal Studios Florida'],
};

function view(overrides: Partial<ComponentProps<typeof UnifiedCatalogSearch>> = {}) {
  const onRetry = vi.fn();
  render(<UnifiedCatalogSearch
    buckets={buckets}
    references={[pin, sipper]}
    isLoading={false}
    isError={false}
    onRetry={onRetry}
    {...overrides}
  />);
  return { onRetry };
}

afterEach(() => cleanup());

describe('UnifiedCatalogSearch', () => {
  it('finds matching items across categories and links each result to its catalog detail', () => {
    view();
    fireEvent.change(screen.getByTestId('input-unified-catalog-search'), { target: { value: 'figment sweater' } });
    expect(screen.getByTestId('text-catalog-search-count').textContent).toBe('1 match');
    expect(screen.getByTestId('link-catalog-search-result-pins:figment-pin-2026').getAttribute('href'))
      .toBe('/catalog/pins/figment-pin-2026');
    expect(screen.getByTestId('img-catalog-search-pins:figment-pin-2026').getAttribute('alt'))
      .toBe('Figment Holiday Sweater Pin');
    expect(screen.getByText('EPCOT · World Showcase')).toBeTruthy();
  });

  it('filters search results by merchandise category, park, and year', () => {
    view();
    fireEvent.change(screen.getByTestId('input-unified-catalog-search'), { target: { value: '2026' } });
    fireEvent.change(screen.getByTestId('select-catalog-search-category'), { target: { value: 'pins' } });
    fireEvent.change(screen.getByTestId('select-catalog-search-park'), { target: { value: 'EPCOT' } });
    fireEvent.change(screen.getByTestId('select-catalog-search-year'), { target: { value: '2026' } });
    expect(screen.getByTestId('text-catalog-search-count').textContent).toBe('1 match');
    expect(screen.getByTestId('link-catalog-search-result-pins:figment-pin-2026')).toBeTruthy();
    expect(screen.queryByTestId('link-catalog-search-result-buckets:train-2026')).toBeNull();
  });

  it('shows a clear empty state and resets query and filters', () => {
    view();
    fireEvent.change(screen.getByTestId('input-unified-catalog-search'), { target: { value: 'NoSuchParkItem' } });
    expect(screen.getByTestId('empty-catalog-search')).toBeTruthy();
    fireEvent.click(screen.getByTestId('button-clear-catalog-search-filters'));
    expect((screen.getByTestId('input-unified-catalog-search') as HTMLInputElement).value).toBe('');
    expect(screen.queryByTestId('empty-catalog-search')).toBeNull();
  });

  it('shows loading and retry states instead of presenting incomplete results', () => {
    const { onRetry } = view({ isLoading: true });
    fireEvent.change(screen.getByTestId('input-unified-catalog-search'), { target: { value: 'figment' } });
    expect(screen.getByTestId('status-catalog-search')).toBeTruthy();
    cleanup();
    const retryView = view({ isError: true });
    fireEvent.change(screen.getByTestId('input-unified-catalog-search'), { target: { value: 'figment' } });
    fireEvent.click(screen.getByTestId('button-retry-catalog-search'));
    expect(retryView.onRetry).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
  });
});

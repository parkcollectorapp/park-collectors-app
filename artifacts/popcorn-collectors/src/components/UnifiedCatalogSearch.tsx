import type { Bucket } from '@workspace/api-client-react';
import { ChevronDown, ImageOff, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'wouter';
import type { ReferenceCatalogItem } from '@/lib/referenceCatalog';
import {
  buildCatalogSearchItems,
  searchCatalogItems,
  type CatalogSearchCategory,
} from '@/lib/catalogSearch';
import './unified-catalog-search.css';

export function UnifiedCatalogSearch({
  buckets,
  references,
  isLoading,
  isError,
  onRetry,
}: {
  buckets: Bucket[];
  references: ReferenceCatalogItem[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  const items = useMemo(() => buildCatalogSearchItems(buckets, references), [buckets, references]);
  const parkOptions = useMemo(
    () => [...new Set(items.flatMap(item => item.parks))].sort((a, b) => a.localeCompare(b)),
    [items],
  );
  const yearOptions = useMemo(
    () => [...new Set(items.flatMap(item => item.years))].sort((a, b) => b - a),
    [items],
  );
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<CatalogSearchCategory>('all');
  const [park, setPark] = useState('');
  const [year, setYear] = useState('');
  const [visibleCount, setVisibleCount] = useState(36);
  const active = Boolean(query.trim() || category !== 'all' || park || year);
  const results = useMemo(() => searchCatalogItems(items, { query, category, park, year }), [items, query, category, park, year]);

  useEffect(() => setVisibleCount(36), [query, category, park, year]);

  const clear = () => {
    setQuery('');
    setCategory('all');
    setPark('');
    setYear('');
  };

  return (
    <section className="unified-catalog-search surface" aria-labelledby="unified-catalog-search-title" data-testid="section-unified-catalog-search">
      <div className="unified-catalog-search-heading">
        <div>
          <span className="eyebrow">SEARCH THE COLLECTOR CABINET</span>
          <h2 className="story" id="unified-catalog-search-title">Find any park collectible</h2>
          <p>Search all collectible catalogs by item name, character, park, year, or an alternate name.</p>
        </div>
      </div>

      <label className="unified-catalog-search-input search-field" htmlFor="unified-catalog-search-input">
        <Search size={18} aria-hidden="true" />
        <span className="sr-only">Search all catalogs</span>
        <input
          id="unified-catalog-search-input"
          type="search"
          value={query}
          onChange={event => setQuery(event.target.value)}
          placeholder="Try Figment, Minnie, a park, or 2026"
          autoComplete="off"
          data-testid="input-unified-catalog-search"
        />
        {query && (
          <button type="button" className="clear-button" onClick={() => setQuery('')} aria-label="Clear search text" data-testid="button-clear-catalog-search">
            <X size={15} aria-hidden="true" />
          </button>
        )}
      </label>

      <div className="unified-catalog-search-filters" aria-label="Filter catalog search">
        <label className="select-wrap">
          <span className="sr-only">Filter by merchandise category</span>
          <select value={category} onChange={event => setCategory(event.target.value as CatalogSearchCategory)} aria-label="Filter by category" data-testid="select-catalog-search-category">
            <option value="all">All categories</option>
            <option value="buckets">Buckets</option>
            <option value="sippers">Sippers</option>
            <option value="pins">Pins</option>
            <option value="loungefly">Loungefly</option>
            <option value="ears">Ears</option>
            <option value="medallions">Medallions</option>
          </select>
          <ChevronDown size={14} aria-hidden="true" />
        </label>
        <label className="select-wrap">
          <span className="sr-only">Filter by park</span>
          <select value={park} onChange={event => setPark(event.target.value)} aria-label="Filter by park" data-testid="select-catalog-search-park">
            <option value="">All parks</option>
            {parkOptions.map(option => <option key={option} value={option}>{option}</option>)}
          </select>
          <ChevronDown size={14} aria-hidden="true" />
        </label>
        <label className="select-wrap">
          <span className="sr-only">Filter by year</span>
          <select value={year} onChange={event => setYear(event.target.value)} aria-label="Filter by year" data-testid="select-catalog-search-year">
            <option value="">All years</option>
            {yearOptions.map(option => <option key={option} value={option}>{option}</option>)}
          </select>
          <ChevronDown size={14} aria-hidden="true" />
        </label>
        {active && <button type="button" className="clear-button unified-catalog-search-clear" onClick={clear} data-testid="button-reset-catalog-search">Clear filters</button>}
      </div>

      {!active ? (
        <p className="unified-catalog-search-hint">Search all catalogs at once. Alternate names and small spelling differences are supported.</p>
      ) : isLoading ? (
        <p className="unified-catalog-search-status" role="status" data-testid="status-catalog-search">Loading catalog records…</p>
      ) : isError ? (
        <div className="unified-catalog-search-error" role="alert" data-testid="error-catalog-search">
          <p>Catalog search could not load complete results.</p>
          <button type="button" className="button-quiet" onClick={onRetry} data-testid="button-retry-catalog-search">Try again</button>
        </div>
      ) : (
        <>
          <p className="unified-catalog-search-count" aria-live="polite" data-testid="text-catalog-search-count">
            {results.length} {results.length === 1 ? 'match' : 'matches'}
          </p>
          {results.length ? (
            <>
              <div className="unified-catalog-search-results">
                {results.slice(0, visibleCount).map(item => (
                  <Link key={item.key} href={item.href} className="unified-catalog-search-result" data-testid={`link-catalog-search-result-${item.key}`}>
                    <span className="unified-catalog-search-photo">
                      <SearchResultPhoto imageUrl={item.imageUrl} name={item.name} testId={`img-catalog-search-${item.key}`} />
                    </span>
                    <span className="unified-catalog-search-result-copy">
                      <span className="unified-catalog-search-category">{item.categoryLabel}</span>
                      <strong className="story">{item.name}</strong>
                      <span className="unified-catalog-search-context">
                        {item.parks.length ? item.parks.slice(0, 2).join(' · ') : 'Park not listed'}
                        {item.parks.length > 2 ? ` +${item.parks.length - 2} more` : ''}
                      </span>
                      <span className="unified-catalog-search-context">
                        {item.years.length ? item.years.slice(0, 3).join(', ') : 'Year not listed'}
                        {item.years.length > 3 ? ` +${item.years.length - 3} more` : ''}
                      </span>
                    </span>
                    <span className="unified-catalog-search-arrow" aria-hidden="true">›</span>
                  </Link>
                ))}
              </div>
              {visibleCount < results.length && (
                <button type="button" className="button-quiet unified-catalog-search-more" onClick={() => setVisibleCount(count => count + 36)} data-testid="button-more-catalog-search">
                  Show more results ({Math.min(visibleCount, results.length)} of {results.length})
                </button>
              )}
            </>
          ) : (
            <div className="unified-catalog-search-empty" data-testid="empty-catalog-search">
              <h3 className="story">No matching catalog items</h3>
              <p>Try another name, park, or year, or clear the filters to search everything.</p>
              <button type="button" className="button-quiet" onClick={clear} data-testid="button-clear-catalog-search-filters">Clear search and filters</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function SearchResultPhoto({ imageUrl, name, testId }: { imageUrl: string | null; name: string; testId: string }) {
  const [failed, setFailed] = useState(!imageUrl);
  if (!imageUrl || failed) {
    return <span className="unified-catalog-search-no-photo" aria-label={`No photo for ${name}`} data-testid={`${testId}-missing`}><ImageOff size={20} aria-hidden="true" /></span>;
  }
  return <img src={imageUrl} alt={name} loading="lazy" onError={() => setFailed(true)} data-testid={testId} />;
}

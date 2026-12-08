import { CatalogBuyNow } from './CatalogBuyNow';
import { RequestReleaseButton } from './ReleaseRequests';
import { upcomingReferenceReleases } from '@/lib/newReleaseReferences';
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, ExternalLink, ImageOff, Search, Sparkles, X } from 'lucide-react';
import { Link } from 'wouter';
import { useGetBuckets, useGetReferenceCatalogAdditions } from '@workspace/api-client-react';
import { referenceCatalogAsOf, referenceCatalogItems, referenceCatalogWithAdditions, usThemeParkLocations, type ReferenceCatalogItem } from '@/lib/referenceCatalog';
import './catalog-chooser.css';
import { ReferenceItemActions } from './ReferenceItemActions';
import { ParkBrandSelector } from './ParkBrandSelector';
import { matchesReferenceParkBrand, type ParkBrand } from '@/lib/parkBrandFilter';
import { UnifiedCatalogSearch } from './UnifiedCatalogSearch';

export const referenceCatalogs = {
  sippers: { label: 'Sippers', mark: 'S' },
  pins: { label: 'Pins', mark: 'P' },
  loungefly: { label: 'Loungefly', mark: 'L' },
  ears: { label: 'Ears', mark: 'E' },
  medallions: { label: 'Medallions', mark: 'M' },
  'ice-cream-buckets': { label: 'Ice Cream Buckets', mark: 'I' },
} as const;

export function formatCatalogDate(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return value;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return new Intl.DateTimeFormat('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(date);
}

const asOfLabel = formatCatalogDate(referenceCatalogAsOf);
const pinReleaseSheets2026Url = 'https://muse.ai/s/disney-pin-release-sheets-2026-xlxv6xdpxthvchr/LbX3NKjcyLnUtsL99r8XD9vRcmto5sKe_7cMEx35Fmg';

export function CatalogChooser() {
  const { data: buckets, isLoading, isError, refetch } = useGetBuckets();
  const additions = useGetReferenceCatalogAdditions();
  const dynamicItems = additions.data ?? [];
  const referenceItems = useMemo(() => referenceCatalogWithAdditions(additions.data), [additions.data]);
  const choices = [
    { key: 'buckets', label: 'Buckets', mark: 'B', detail: 'Browse the popcorn bucket catalog, with release history and collector details.', href: '/catalog/buckets', count: buckets?.length ?? null },
    ...Object.entries(referenceCatalogs).map(([key, item]) => {
      const count = referenceCatalogItems.filter(entry => entry.category === key).length +
        dynamicItems.filter(entry => entry.category === key).length;
      return {
        key, ...item, count,
        detail: count ? `Researched ${item.label.toLowerCase()} with sources.` : `The ${item.label.toLowerCase()} reference catalog is being researched.`,
        href: `/catalog/${key}`,
      };
    }),
  ];
  return (
    <section className="catalog-chooser reveal" aria-labelledby="catalog-chooser-title">
      <div className="catalog-chooser-heading">
        <div className="eyebrow"><Sparkles size={14} aria-hidden="true" /> THE COLLECTOR CABINET</div>
        <h1 className="story" id="catalog-chooser-title">Choose a catalog</h1>
        <p>Select the kind of park-day collectible you want to explore.</p>
      </div>
      <UnifiedCatalogSearch
        buckets={buckets ?? []}
        references={referenceItems}
        isLoading={isLoading || additions.isLoading}
        isError={isError || additions.isError}
        onRetry={() => { void refetch(); void additions.refetch(); }}
      />
      <div className="catalog-choice-grid">
        {choices.map((choice, i) => (
          <Link key={choice.key} href={choice.href} className="catalog-choice-card surface" style={{ animationDelay: `${i * 50}ms` }} data-testid={`link-catalog-${choice.key}`}>
            <span className="catalog-choice-mark" aria-hidden="true">{choice.mark}</span>
            <span className="catalog-choice-copy">
              <strong className="story">{choice.label}</strong>
              <small>{choice.detail}</small>
            </span>
            <span className="catalog-choice-foot">
                <span className={`catalog-choice-count ${choice.count === 0 ? 'is-empty' : ''}`} data-testid={`count-catalog-${choice.key}`}>
                  {choice.count !== null ? `${choice.count} ${choice.count === 1 ? 'item' : 'items'}` : isLoading ? 'Counting…' : 'Count unavailable'}
                </span>
              <ArrowRight className="catalog-choice-arrow" size={18} aria-hidden="true" />
            </span>
          </Link>
        ))}
      </div>
      {isError && <p role="alert">The bucket count could not be loaded. <button type="button" className="text-button" onClick={() => void refetch()}>Try again</button></p>}
      <p className="catalog-chooser-honesty">Reference counts reflect sourced records researched as of {asOfLabel}. They are not an exhaustive U.S. or worldwide inventory.</p>
    </section>
  );
}

export function ItemPhoto({ item }: { item: ReferenceCatalogItem }) {
  const [failed, setFailed] = useState(false);
  if (!item.imageUrl || failed) {
    return (
      <div className="ref-photo ref-photo-missing" role="img" aria-label={`Photo unavailable for ${item.name}`} data-testid={`img-missing-${item.id}`}>
        <ImageOff size={24} aria-hidden="true" />
        <span>{item.imageUrl ? 'Source photo could not load' : 'No source photo supplied'}</span>
      </div>
    );
  }
  return (
    <div className="ref-photo">
      <img src={item.imageUrl} alt={item.name} loading="lazy" onError={() => setFailed(true)} data-testid={`img-reference-${item.id}`} />
    </div>
  );
}

export function ReferenceCard({ item, index }: { item: ReferenceCatalogItem; index: number }) {
  const newRelease = upcomingReferenceReleases().some(release => release.id === item.id);
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const upcoming = item.releaseStatus === 'announced' && (!item.releaseDate || item.releaseDate > today);
  return (
    <article className="ref-card surface" style={{ animationDelay: `${Math.min(index, 12) * 40}ms` }} data-testid={`card-reference-${item.id}`}>
      <Link href={`/catalog/${item.category}/${item.id}`} className="ref-photo-link" aria-label={`View details for ${item.name}`} data-testid={`link-reference-photo-${item.id}`}>
        <ItemPhoto item={item} />
      </Link>
      <div className="ref-body">
        <div className="ref-year">{referenceCatalogs[item.category].label}{item.year ? ` · ${item.year}` : ''}{item.resorts.length ? ` · ${item.resorts.join(', ')}` : ''}</div>
        {item.releaseStatus && <span className="eyebrow">{upcoming ? 'NEW RELEASE · ANNOUNCED' : 'NEW RELEASE'}</span>}
        <h2 className="story"><Link href={`/catalog/${item.category}/${item.id}`} className="ref-title-link" data-testid={`link-reference-${item.id}`}>{item.name}</Link></h2>
        {item.location && <p className="ref-location">{item.location}</p>}
        <dl className="ref-facts">
          <div>
            <dt>Availability</dt>
            <dd data-testid={`text-availability-${item.id}`}>
              {item.releaseDate ? `${upcoming ? 'Expected release' : 'Released'} ${formatCatalogDate(item.releaseDate)}` : item.releaseStatus === 'announced' ? `Announced ${formatCatalogDate(item.reportedOn)} · Release date TBA` : `${item.listingEvidence ? 'Listed by source' : 'Reported available'} ${formatCatalogDate(item.reportedOn)}`}
            </dd>
          </div>
          <div>
            <dt>Reported price</dt>
            <dd data-testid={`text-price-${item.id}`}>{item.price ?? 'Not supplied by source'}</dd>
          </div>
        </dl>
        {item.notes && <p className="ref-notes">{item.notes}</p>}
        <Link href={`/catalog/${item.category}/${item.id}`} className="ref-detail-link" data-testid={`link-reference-detail-${item.id}`}>View details <ArrowRight size={13} aria-hidden="true" /></Link>
        <ReferenceItemActions itemId={item.id} />
        {!newRelease && <CatalogBuyNow category={item.category} itemId={item.id} name={item.name}/>}
        <RequestReleaseButton category={item.category} itemId={item.id} name={item.name} releaseDate={item.releaseDate} buyNow={newRelease}/>
        <div className="ref-source">
          {item.imageCredit && <span className="ref-credit">Photo: {item.imageCredit}</span>}
          {item.sourceUrl ? <a href={item.sourceUrl} target="_blank" rel="noreferrer" className="text-link" data-testid={`link-source-${item.id}`}>
            {item.sourceTitle || 'View source'} <ExternalLink size={12} aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span>
          </a> : <span>{item.sourceTitle || 'Source link not supplied'}</span>}
          {!!item.additionalSources?.length && (
            <details>
              <summary>More availability reports</summary>
              {item.additionalSources.map(source => (
                <a key={source.url} href={source.url} target="_blank" rel="noreferrer" className="text-link">
                  {source.title} <ExternalLink size={12} aria-hidden="true" />
                </a>
              ))}
            </details>
          )}
        </div>
      </div>
    </article>
  );
}

export function CatalogCategoryPage({ category }: { category: string }) {
  const catalog = referenceCatalogs[category as keyof typeof referenceCatalogs];
  const additions = useGetReferenceCatalogAdditions();
  const items = useMemo(() => referenceCatalogWithAdditions(additions.data)
    .filter(item => item.category === category), [category, additions.data]);
  const [query, setQuery] = useState('');
  const [resort, setResort] = useState('');
  const [parkBrand, setParkBrand] = useState<ParkBrand>('all');
  const [announcedOnly, setAnnouncedOnly] = useState(false);
  const [year2026Only, setYear2026Only] = useState(false);
  const [visibleCount, setVisibleCount] = useState(60);
  useEffect(() => { setQuery(''); setResort(''); setParkBrand('all'); setAnnouncedOnly(false); setYear2026Only(false); }, [category]);
  useEffect(() => { setVisibleCount(60); }, [category, query, resort, parkBrand, announcedOnly, year2026Only]);
  const resorts = useMemo(() => [...new Set([...items.flatMap(i => i.resorts), ...usThemeParkLocations])].sort(), [items]);
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter(item => matchesReferenceParkBrand(item, parkBrand) && (!year2026Only || item.year === 2026) && (!announcedOnly || Boolean(item.releaseStatus)) && (!resort || item.resorts.includes(resort)) && (!q ||
      [item.name, item.location, item.notes, item.sourceTitle, ...item.resorts].join(' ').toLowerCase().includes(q)));
  }, [items, query, resort, parkBrand, announcedOnly, year2026Only]);

  if (!catalog) {
    return (
      <section className="catalog-empty-page surface">
        <div className="eyebrow">REFERENCE CATALOG</div>
        <h1 className="story">Catalog not found</h1>
        <p>Choose one of the available catalogs to continue.</p>
        <Link href="/catalog" className="button-quiet"><ArrowLeft size={16} /> Choose a catalog</Link>
      </section>
    );
  }

  const lower = catalog.label.toLowerCase();
  if (!items.length && additions.isLoading) {
    return <section className="catalog-empty-page surface reveal" data-testid={`page-catalog-${category}`}>
      <Link href="/catalog" className="back-link"><ArrowLeft size={16} /> All catalogs</Link>
      <div className="eyebrow">REFERENCE CATALOG</div><h1 className="story">{catalog.label}</h1><p role="status">Loading catalog items…</p>
      <ParkBrandSelector value={parkBrand} onChange={setParkBrand} />
    </section>;
  }

  if (!items.length) {
    return (
      <section className="catalog-empty-page surface reveal" data-testid={`page-catalog-${category}`}>
        <Link href="/catalog" className="back-link"><ArrowLeft size={16} /> All catalogs</Link>
        <div className="catalog-empty-mark" aria-hidden="true">{catalog.mark}</div>
        <div className="eyebrow">REFERENCE CATALOG</div>
        <h1 className="story">{catalog.label}</h1>
        <ParkBrandSelector value={parkBrand} onChange={setParkBrand} />
        <p>No verified {lower} catalog entries have been added yet. Items will appear here when catalog records are available.</p>
        <p className="catalog-empty-note">No sample products are being shown.</p>
      </section>
    );
  }

  const clear = () => { setQuery(''); setResort(''); setParkBrand('all'); setAnnouncedOnly(false); setYear2026Only(false); };
  return (
    <section className="ref-page" data-testid={`page-catalog-${category}`}>
      <Link href="/catalog" className="back-link"><ArrowLeft size={16} /> All catalogs</Link>
      <header className="ref-head reveal">
        <span className="catalog-empty-mark" aria-hidden="true">{catalog.mark}</span>
        <div>
          <div className="eyebrow">REFERENCE CATALOG</div>
          <h1 className="story">{catalog.label}</h1>
          <p>Sourced reference records, separate from member marketplace offers.</p>
        </div>
      </header>
      <ParkBrandSelector value={parkBrand} onChange={brand => { setParkBrand(brand); setResort(''); }} />
      <p className="ref-honesty surface" data-testid="text-coverage">
        <Sparkles size={15} aria-hidden="true" />
        <span>Researched as of {asOfLabel}. Each entry links to its source; this is not an exhaustive U.S. or worldwide inventory. Unknown release dates and years are not guessed. Retailer entries show when the source listing was checked, not an original release date.</span>
      </p>
      {category === 'pins' && (
        <aside className="pin-release-archive surface" aria-label="2026 pin release sheets" data-testid="panel-pin-release-sheets">
          <div className="pin-release-archive-copy">
            <div className="eyebrow">2026 PIN RELEASE SHEETS</div>
            <h2 className="story">Browse the park pins and monthly sheets</h2>
            <p>The catalog keeps park pins as individual records with their own source links. The shared archive lists January–November 2026 sheets for Walt Disney World, Disneyland, and Disneyland Paris. It also includes separate Disney Store material, which is not included as a park catalog item.</p>
            <small>Muse labels the shared archive user-generated and unverified. Check each release against its cited source.</small>
          </div>
          <div className="pin-release-archive-actions">
            <button
              type="button"
              className={`ref-chip ${year2026Only ? 'active' : ''}`}
              aria-pressed={year2026Only}
              onClick={() => setYear2026Only(value => !value)}
              data-testid="button-2026-park-pins"
            >
              {year2026Only ? 'Show all pins' : 'Browse 2026 pins'}
            </button>
            <a href={pinReleaseSheets2026Url} target="_blank" rel="noreferrer" className="text-link" data-testid="link-2026-pin-release-sheets">
              Open release-sheet archive <ExternalLink size={13} aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span>
            </a>
          </div>
        </aside>
      )}
      <div className="ref-tools surface">
        <label className="search-field">
          <Search size={18} aria-hidden="true" />
          <input value={query} onChange={e => setQuery(e.target.value)} placeholder={`Search ${lower}, locations, notes…`} aria-label={`Search ${lower}`} data-testid="input-reference-search" />
        </label>
        {resorts.length > 0 && (
          <div className="ref-resorts" role="group" aria-label="Filter by park or resort">
            <button type="button" aria-pressed={!resort} className={`ref-chip ${!resort ? 'active' : ''}`} onClick={() => setResort('')} data-testid="button-resort-all">All parks and resorts</button>
            {resorts.map(r => (
              <button key={r} type="button" aria-pressed={resort === r} className={`ref-chip ${resort === r ? 'active' : ''}`} onClick={() => setResort(resort === r ? '' : r)} data-testid={`button-resort-${r}`}>{r}</button>
            ))}
          </div>
        )}
      </div>
      <div className="results-meta" aria-live="polite">
        <span data-testid="text-reference-count">{filtered.length} of {items.length} {items.length === 1 ? 'record' : 'records'}</span>
        {(category === 'pins' || items.some(item => item.releaseStatus)) && <button type="button" className={`ref-chip ${announcedOnly ? 'active' : ''}`} aria-pressed={announcedOnly} onClick={() => setAnnouncedOnly(!announcedOnly)}>New releases</button>}
        {(query || resort || parkBrand !== 'all' || announcedOnly || year2026Only) && <button type="button" className="clear-button" onClick={clear}><X size={12} aria-hidden="true" /> Clear</button>}
      </div>
      {filtered.length ? (
        <>
          <div className="ref-grid">{filtered.slice(0, visibleCount).map((item, i) => <ReferenceCard key={item.id} item={item} index={i} />)}</div>
          {visibleCount < filtered.length && (
            <button type="button" className="button-quiet" onClick={() => setVisibleCount(count => count + 60)} data-testid="button-more-reference">
              Show more {lower} ({Math.min(visibleCount, filtered.length)} of {filtered.length} shown)
            </button>
          )}
        </>
      ) : (
        <div className="empty-panel">
          <div className="empty-icon"><Search size={22} aria-hidden="true" /></div>
          <h3 className="story">No matching {lower}</h3>
          <p>Try another search or park.</p>
          <button type="button" className="button-quiet" onClick={clear} data-testid="button-reset-reference">Reset filters</button>
        </div>
      )}
    </section>
  );
}

import { ArrowRight } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'wouter';
import { collectorCategories, type CategoryCounts, type CollectorCategory } from '@/lib/collectorCategories';
import './category-selector.css';

type Props = {
  label: string;
  active?: CollectorCategory;
  counts?: Partial<CategoryCounts>;
  descriptions?: Partial<Record<CollectorCategory, string>>;
  images?: Partial<Record<CollectorCategory, string>>;
  countStatuses?: Partial<Record<CollectorCategory, 'loading' | 'error' | 'ready'>>;
  status?: 'loading' | 'error' | 'ready';
  noun?: [string, string];
  onRetry?: () => void;
  testPrefix: string;
} & ({ onSelect: (key: CollectorCategory) => void; hrefFor?: never } | { hrefFor: (key: CollectorCategory) => string; onSelect?: never });

const contextDetail: Record<string, string> = {
  marketplace: 'Available {x} listings, grouped by design.',
  wishlist: 'The {x} you are hoping to add to your cabinet.',
  releases: 'Newly announced and upcoming {x}.',
};
const detailFor = (prefix: string, label: string) => (contextDetail[prefix] ?? 'Browse {x} in this collection.').replace('{x}', label.toLowerCase());

function CategoryMark({ category, mark, imageUrl, testPrefix }: {
  category: CollectorCategory;
  mark: string;
  imageUrl?: string;
  testPrefix: string;
}) {
  const [failed, setFailed] = useState(false);
  const hasImage = Boolean(imageUrl?.trim()) && !failed;
  return <span
    className={`cat-select-mark ${hasImage ? 'has-image' : ''}`}
    aria-hidden="true"
    data-testid={`mark-${testPrefix}-${category}`}
  >
    {hasImage
      ? <img className="cat-select-mark-photo" src={imageUrl} alt="" onError={() => setFailed(true)} />
      : mark}
  </span>;
}

/** Shared category chooser with per-context counts and optional labels. */
export function CategorySelector({ label, active, counts, descriptions, images, countStatuses, status = 'ready', noun = ['item', 'items'], onRetry, testPrefix, ...mode }: Props) {
  return <div className="cat-select-wrap">
    <nav className="cat-select" aria-label={label} data-testid={`${testPrefix}-categories`}>
      {collectorCategories.map(c => {
        const isActive = c.key === active;
        const n = counts?.[c.key];
        const categoryStatus = countStatuses?.[c.key] ?? status;
        const countText = categoryStatus === 'loading' ? 'Counting' : categoryStatus === 'error' || n === undefined ? 'Count unavailable' : `${n} ${n === 1 ? noun[0] : noun[1]}`;
        const inner = <>
          <CategoryMark key={`${c.key}-${images?.[c.key] ?? ''}`} category={c.key} mark={c.mark} imageUrl={images?.[c.key]} testPrefix={testPrefix} />
          <span className="cat-select-copy">
            <span className="cat-select-label story">{c.label}</span>
            <small className="cat-select-detail" aria-hidden="true">{descriptions?.[c.key] ?? detailFor(testPrefix, c.label)}</small>
          </span>
          <span className="cat-select-foot" aria-hidden="true">
            <span className={`cat-select-count ${categoryStatus === 'ready' && n === 0 ? 'is-empty' : ''} ${categoryStatus !== 'ready' ? 'is-unknown' : ''}`} data-testid={`count-${testPrefix}-${c.key}`}>
              {categoryStatus === 'ready' && n !== undefined ? n : categoryStatus === 'loading' ? '…' : '?'}
            </span>
            <span className="cat-select-count-noun">{categoryStatus === 'ready' && n !== undefined ? (n === 1 ? noun[0] : noun[1]) : categoryStatus === 'loading' ? 'counting' : 'unavailable'}</span>
            <ArrowRight className="cat-select-arrow" size={18} />
          </span>
          <span className="sr-only">, {countText}</span>
        </>;
        const cls = `cat-select-item ${isActive ? 'active' : ''}`;
        return 'hrefFor' in mode && mode.hrefFor
          ? <Link key={c.key} href={mode.hrefFor(c.key)} className={cls} aria-current={isActive ? 'page' : undefined} data-testid={`link-${testPrefix}-${c.key}`}>{inner}</Link>
          : <button key={c.key} type="button" className={cls} aria-pressed={isActive} onClick={() => mode.onSelect?.(c.key)} data-testid={`button-${testPrefix}-${c.key}`}>{inner}</button>;
      })}
    </nav>
    {status === 'error' && <p className="cat-select-note" role="alert">Category counts could not be loaded.{onRetry && <> <button type="button" className="text-button" onClick={onRetry}>Try again</button></>}</p>}
  </div>;
}

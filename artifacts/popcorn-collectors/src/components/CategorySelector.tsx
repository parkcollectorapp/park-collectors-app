import { Link } from 'wouter';
import { collectorCategories, type CategoryCounts, type CollectorCategory } from '@/lib/collectorCategories';
import './category-selector.css';

type Props = {
  label: string;
  active: CollectorCategory;
  counts?: CategoryCounts;
  status?: 'loading' | 'error' | 'ready';
  noun?: [string, string];
  onRetry?: () => void;
  testPrefix: string;
} & ({ onSelect: (key: CollectorCategory) => void; hrefFor?: never } | { hrefFor: (key: CollectorCategory) => string; onSelect?: never });

/** Shared six-category chooser with per-context counts (Wishlist, Marketplace, New releases). */
export function CategorySelector({ label, active, counts, status = 'ready', noun = ['item', 'items'], onRetry, testPrefix, ...mode }: Props) {
  return <div className="cat-select-wrap">
    <nav className="cat-select" aria-label={label} data-testid={`${testPrefix}-categories`}>
      {collectorCategories.map(c => {
        const isActive = c.key === active;
        const n = counts?.[c.key];
        const countText = status === 'loading' ? 'Counting' : status === 'error' || n === undefined ? 'Count unavailable' : `${n} ${n === 1 ? noun[0] : noun[1]}`;
        const inner = <>
          <span className="cat-select-mark" aria-hidden="true">{c.mark}</span>
          <span className="cat-select-label">{c.label}</span>
          <span aria-hidden="true" className={`cat-select-count ${status === 'ready' && n === 0 ? 'is-empty' : ''} ${status !== 'ready' ? 'is-unknown' : ''}`} data-testid={`count-${testPrefix}-${c.key}`}>
            {status === 'ready' && n !== undefined ? n : status === 'loading' ? '…' : '?'}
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

import { useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { getGetListingWithdrawalReportQueryKey, useGetListingWithdrawalReport } from '@workspace/api-client-react';
import type { GetListingWithdrawalReportParams, ListingWithdrawal } from '@workspace/api-client-react';
import { withdrawalActionLabels, withdrawalReasonLabels } from './ListingWithdrawalDialog';
import './listing-withdrawal.css';

export type SellerTally = { memberId: string; memberName: string; canceled: number; deleted: number; total: number; records: ListingWithdrawal[] };

/** Counts listing records (not item quantities) per seller, most withdrawals first. */
export function tallyBySeller(records: ListingWithdrawal[]): SellerTally[] {
  const map = new Map<string, SellerTally>();
  for (const r of records) {
    const t = map.get(r.memberId) ?? { memberId: r.memberId, memberName: r.memberName, canceled: 0, deleted: 0, total: 0, records: [] };
    if (r.action === 'canceled') t.canceled++; else t.deleted++;
    t.total++;
    t.records.push(r);
    map.set(r.memberId, t);
  }
  return [...map.values()].sort((a, b) => b.total - a.total || a.memberName.localeCompare(b.memberName));
}

export function periodLabel(year: number, quarter: number | null | undefined) {
  return quarter ? `Q${quarter} ${year}` : `Full year ${year}`;
}

export function ListingWithdrawalReport({ ownerId }: { ownerId: string | undefined }) {
  const currentYear = new Date().getUTCFullYear();
  const years = useMemo(() => Array.from({ length: Math.max(1, currentYear - 2019) }, (_, i) => currentYear - i), [currentYear]);
  const [year, setYear] = useState(currentYear);
  const [quarter, setQuarter] = useState<number | 0>(0);
  const [open, setOpen] = useState<string | null>(null);
  const params: GetListingWithdrawalReportParams = quarter ? { year, quarter } : { year };
  const { data, isLoading, isError, refetch, isFetching, dataUpdatedAt } = useGetListingWithdrawalReport(params, {
    query: { queryKey: [...getGetListingWithdrawalReportQueryKey(params), ownerId], enabled: !!ownerId, staleTime: 30000, refetchInterval: 60000 },
  });
  const sellers = useMemo(() => tallyBySeller(data?.records ?? []), [data]);
  const totals = sellers.reduce((a, s) => ({ canceled: a.canceled + s.canceled, deleted: a.deleted + s.deleted }), { canceled: 0, deleted: 0 });

  return <section className="osr surface lwr" aria-labelledby="lwr-title" data-testid="section-listing-withdrawals">
    <header className="osr-head">
      <div>
        <div className="eyebrow">OWNER ONLY</div>
        <h2 id="lwr-title" className="story">Canceled and deleted listings</h2>
        <p className="osr-sub">Counts are listing records, not item quantities. Periods are UTC calendar quarters. History starts when reasons began being recorded.{dataUpdatedAt ? <> Updated {new Date(dataUpdatedAt).toLocaleTimeString()}.</> : null}</p>
      </div>
      <div className="osr-controls">
        <label className="osr-year"><span className="sr-only">Withdrawal year</span>
          <select value={year} onChange={e => setYear(Number(e.target.value))} aria-label="Withdrawal year" data-testid="select-withdrawal-year">{years.map(y => <option key={y} value={y}>{y}</option>)}</select>
        </label>
        <div className="lwr-quarters" role="group" aria-label="Period">
          {[0, 1, 2, 3, 4].map(q => <button key={q} type="button" className={quarter === q ? 'is-on' : ''} aria-pressed={quarter === q} onClick={() => setQuarter(q)} data-testid={`button-period-${q ? `q${q}` : 'year'}`}>{q ? `Q${q}` : 'Year'}</button>)}
        </div>
        <button type="button" className="button-quiet osr-refresh" onClick={() => void refetch()} disabled={!ownerId || isFetching} data-testid="button-refresh-withdrawals">
          <RefreshCw size={14} className={isFetching ? 'osr-spin' : ''} aria-hidden="true" /> Refresh
        </button>
      </div>
    </header>
    {!ownerId || isLoading ? <div className="osr-skeleton" aria-label="Loading withdrawal report"><div className="skeleton" /><div className="skeleton" /></div>
    : isError || !data ? <div className="osr-alert" role="alert"><AlertTriangle size={16} /><div><strong>The withdrawal report could not be loaded.</strong><button className="button-quiet" type="button" onClick={() => void refetch()} data-testid="button-retry-withdrawals">Try again</button></div></div>
    : <>
      <div className="osr-totals">
        <div><span>Canceled · {periodLabel(data.year, data.quarter)}</span><strong data-testid="total-withdraw-canceled">{totals.canceled}</strong></div>
        <div><span>Deleted</span><strong data-testid="total-withdraw-deleted">{totals.deleted}</strong></div>
        <div><span>Sellers</span><strong data-testid="total-withdraw-sellers">{sellers.length}</strong></div>
      </div>
      {!sellers.length ? <p className="osr-empty" data-testid="empty-withdrawals">No listings were canceled or deleted in {periodLabel(data.year, data.quarter)}.</p>
      : <div className="osr-table-wrap"><table className="osr-table">
        <thead><tr><th>Seller</th><th>Canceled</th><th>Deleted</th><th>Total</th><th /></tr></thead>
        <tbody>{sellers.flatMap(s => [
          <tr key={s.memberId} data-testid={`row-withdraw-seller-${s.memberId}`}>
            <th scope="row">{s.memberName}</th>
            <td data-label="Canceled">{s.canceled}</td><td data-label="Deleted">{s.deleted}</td><td data-label="Total"><strong>{s.total}</strong></td>
            <td><button type="button" className="small-action" aria-expanded={open === s.memberId} onClick={() => setOpen(open === s.memberId ? null : s.memberId)} data-testid={`button-withdraw-details-${s.memberId}`}>{open === s.memberId ? 'Hide' : 'Details'}</button></td>
          </tr>,
          open === s.memberId && <tr key={`${s.memberId}-d`} className="lwr-detail-row"><td colSpan={5}><ul className="lwr-history" data-testid={`list-withdraw-history-${s.memberId}`}>
            {[...s.records].sort((a, b) => b.removedAt.localeCompare(a.removedAt)).map(r => <li key={r.id} data-testid={`item-withdrawal-${r.id}`}>
              <span className={`lwr-tag lwr-${r.action}`}>{withdrawalActionLabels[r.action]}</span>
              <strong>{r.itemName}</strong>
              <span>{withdrawalReasonLabels[r.reason]}</span>
              <time dateTime={r.removedAt}>{new Date(r.removedAt).toLocaleString(undefined, { timeZone: 'UTC' })} UTC</time>
              {r.note && <p>{r.note}</p>}
            </li>)}
          </ul></td></tr>,
        ])}</tbody>
      </table></div>}
    </>}
  </section>;
}

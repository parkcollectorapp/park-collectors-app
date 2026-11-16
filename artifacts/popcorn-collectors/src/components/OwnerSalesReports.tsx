import { useMemo, useState } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { getGetOwnerSalesReportQueryKey, useGetOwnerSalesReport } from '@workspace/api-client-react';
import type { OwnerSalesMonth, OwnerSalesReport } from '@workspace/api-client-react';
import './owner-sales-reports.css';

export function formatCents(cents: number, currency = 'USD') {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency, minimumFractionDigits: 2 }).format(cents / 100);
}

export function monthLabel(month: string) {
  const [y, m] = month.split('-').map(Number);
  if (!y || !m) return month;
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
}

type NumKey = Exclude<keyof OwnerSalesMonth, 'month'>;
export function sumMonths(months: OwnerSalesMonth[]) {
  const keys: NumKey[] = ['membershipPayments', 'membershipCollectedCents', 'marketplaceOrders', 'marketplaceGrossCents', 'marketplaceRefundedCents', 'marketplacePlatformEarnedCents', 'marketplaceProcessingAllowanceCents', 'marketplaceSellerPaidCents'];
  const t = Object.fromEntries(keys.map(k => [k, 0])) as Record<NumKey, number>;
  for (const m of months) for (const k of keys) t[k] += m[k] ?? 0;
  return t;
}

function ModeBadge({ mode }: { mode: OwnerSalesReport['stripeMode'] }) {
  if (mode === 'test') return <span className="osr-badge osr-badge-test" data-testid="badge-stripe-mode">Stripe test mode: not real money</span>;
  if (mode === 'live') return <span className="osr-badge osr-badge-live" data-testid="badge-stripe-mode">Stripe live</span>;
  return <span className="osr-badge osr-badge-unavailable" data-testid="badge-stripe-mode">Stripe mode unknown</span>;
}

export function OwnerSalesReports({ ownerId }: { ownerId: string | undefined }) {
  const currentYear = new Date().getUTCFullYear();
  const years = useMemo(() => Array.from({ length: Math.max(1, currentYear - 2019) }, (_, i) => currentYear - i), [currentYear]);
  const [year, setYear] = useState(currentYear);
  const { data, isLoading, isError, refetch, isFetching } = useGetOwnerSalesReport({ year }, {
    query: { queryKey: [...getGetOwnerSalesReportQueryKey({ year }), ownerId], staleTime: 60000, enabled: !!ownerId },
  });
  const cur = data?.currency || 'USD';
  const money = (c: number) => formatCents(c, cur);
  const totals = useMemo(() => sumMonths(data?.months ?? []), [data]);

  return <section className="osr surface" aria-labelledby="osr-title" data-testid="section-owner-sales">
    <header className="osr-head">
      <div>
        <div className="eyebrow">OWNER'S LEDGER</div>
        <h2 id="osr-title" className="story">Monthly sales reports</h2>
        <p className="osr-sub">Months in {data?.timezone || 'UTC'}, amounts in {cur}.{data && <> Generated {new Date(data.generatedAt).toLocaleString()}.</>}</p>
      </div>
      <div className="osr-controls">
        {data && <ModeBadge mode={data.stripeMode} />}
        <label className="osr-year"><span className="sr-only">Report year</span>
          <select value={year} onChange={e => setYear(Number(e.target.value))} data-testid="select-report-year" aria-label="Report year">
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <button type="button" className="button-quiet osr-refresh" onClick={() => void refetch()} disabled={!ownerId || isFetching} data-testid="button-refresh-sales">
          <RefreshCw size={14} className={isFetching ? 'osr-spin' : ''} aria-hidden="true" /> Refresh
        </button>
      </div>
    </header>

    {!ownerId || isLoading ? <div className="osr-skeleton" aria-label="Loading sales report"><div className="skeleton" /><div className="skeleton" /></div>
    : isError || !data ? <div className="osr-alert" role="alert"><AlertTriangle size={16} /><div><strong>The sales report could not be loaded.</strong><p>Nothing is shown rather than guessing at figures.</p><button className="button-quiet" type="button" onClick={() => void refetch()} data-testid="button-retry-sales">Try again</button></div></div>
    : <>
      {data.stripeMode === 'test' && <div className="osr-alert osr-alert-test" data-testid="alert-test-mode"><AlertTriangle size={16} /><div><strong>Stripe test mode.</strong><p>Historical membership figures come from Stripe test payments, not real income. Marketplace figures are recorded orders from this app environment.</p></div></div>}

      <article className="osr-block" data-testid="report-membership">
        <h3 className="story">Historical membership receipts</h3>
        <p className="osr-note">These records are retained for bookkeeping. App access is free, and new membership charges are disabled.</p>
        {!data.membershipAvailable ? <div className="osr-alert" role="alert" data-testid="alert-membership-unavailable"><AlertTriangle size={16} /><div><strong>Historical receipts are unavailable for {year}.</strong><p>{data.membershipError || 'Stripe could not be reached.'} This is not zero income.</p></div></div> : <>
          <div className="osr-totals">
            <div><span>Collected {year}</span><strong data-testid="total-membership-collected">{money(totals.membershipCollectedCents)}</strong></div>
            <div><span>Payments</span><strong data-testid="total-membership-payments">{totals.membershipPayments}</strong></div>
          </div>
          {totals.membershipPayments === 0 && <p className="osr-empty" data-testid="empty-membership">No historical membership receipts were recorded in {year}.</p>}
          <div className="osr-table-wrap"><table className="osr-table">
            <thead><tr><th>Month</th><th>Payments</th><th>Collected</th></tr></thead>
            <tbody>{data.months.map(m => <tr key={m.month} data-testid={`row-membership-${m.month}`} className={m.membershipPayments ? '' : 'osr-zero'}>
              <th scope="row">{monthLabel(m.month)}</th>
              <td data-label="Payments">{m.membershipPayments}</td>
              <td data-label="Collected">{money(m.membershipCollectedCents)}</td>
            </tr>)}</tbody>
          </table></div>
        </>}
      </article>

      <article className="osr-block" data-testid="report-marketplace">
        <h3 className="story">Marketplace sales</h3>
        <ul className="osr-rules">
          <li>Paid, refund, and release events each count in their own month (UTC). Unpaid and canceled orders are excluded.</li>
          <li>Buyer gross is item plus shipping paid by buyers. It is not platform income.</li>
          <li>Platform earned is fees on released orders only; seller money is excluded. Money still held is not earnings.</li>
          <li>Processing allowance is what was collected on released orders, not actual Stripe costs.</li>
          <li>Marketplace figures use this app's recorded orders and full refunds, not a Stripe settlement or bank statement. Changes made only in Stripe may not be reflected here.</li>
        </ul>
        <div className="osr-totals osr-totals-wide">
          <div><span>Paid orders</span><strong data-testid="total-market-orders">{totals.marketplaceOrders}</strong></div>
          <div><span>Buyer gross</span><strong data-testid="total-market-gross">{money(totals.marketplaceGrossCents)}</strong></div>
          <div><span>Refunded</span><strong data-testid="total-market-refunded">{money(totals.marketplaceRefundedCents)}</strong></div>
          <div className="osr-earned"><span>Platform earned</span><strong data-testid="total-market-earned">{money(totals.marketplacePlatformEarnedCents)}</strong></div>
          <div><span>Processing allowance</span><strong data-testid="total-market-processing">{money(totals.marketplaceProcessingAllowanceCents)}</strong></div>
          <div><span>Seller payouts</span><strong data-testid="total-market-seller">{money(totals.marketplaceSellerPaidCents)}</strong></div>
        </div>
        {totals.marketplaceOrders === 0 && totals.marketplaceRefundedCents === 0 && totals.marketplaceSellerPaidCents === 0 && <p className="osr-empty" data-testid="empty-marketplace">No marketplace activity was recorded in {year}.</p>}
        <div className="osr-table-wrap"><table className="osr-table">
          <thead><tr><th>Month</th><th>Paid orders</th><th>Buyer gross</th><th>Refunded</th><th>Platform earned</th><th>Processing allowance</th><th>Seller payouts</th></tr></thead>
          <tbody>{data.months.map(m => <tr key={m.month} data-testid={`row-marketplace-${m.month}`}>
            <th scope="row">{monthLabel(m.month)}</th>
            <td data-label="Paid orders">{m.marketplaceOrders}</td>
            <td data-label="Buyer gross">{money(m.marketplaceGrossCents)}</td>
            <td data-label="Refunded">{money(m.marketplaceRefundedCents)}</td>
            <td data-label="Platform earned" className="osr-earned-cell">{money(m.marketplacePlatformEarnedCents)}</td>
            <td data-label="Processing allowance">{money(m.marketplaceProcessingAllowanceCents)}</td>
            <td data-label="Seller payouts">{money(m.marketplaceSellerPaidCents)}</td>
          </tr>)}</tbody>
        </table></div>
      </article>
    </>}
  </section>;
}

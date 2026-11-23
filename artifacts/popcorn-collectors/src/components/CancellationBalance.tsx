import { Scale } from 'lucide-react';
import { useGetCancellationBalance, getGetCancellationBalanceQueryKey } from '@workspace/api-client-react';
import { centsLabel } from '@/lib/marketplaceMoney';

export function CancellationBalance() {
  const { data, isLoading, isError, refetch } = useGetCancellationBalance({ query: { queryKey: getGetCancellationBalanceQueryKey(), refetchInterval: 30_000 } });
  if (isLoading) return <section className="payout-card surface" aria-label="Loading cancellation balance"><div className="skeleton" /></section>;
  if (isError || !data) return <section className="payout-card surface"><p className="form-error">Cancellation balance could not be loaded.</p><button className="button-quiet" onClick={() => void refetch()}>Try again</button></section>;
  if (!data.fees.length && data.outstandingCents === 0) return null;
  return <section className="payout-card surface" data-testid="card-cancellation-balance">
    <div className="payout-head"><Scale size={20} /><div><div className="eyebrow">SELLER CANCELLATION FEES</div><h2 className="story">Manual order cancellations</h2></div></div>
    <p><strong data-testid="text-outstanding">Outstanding {centsLabel(data.outstandingCents)}</strong>{data.reservedCents > 0 && <> · includes {centsLabel(data.reservedCents)} reserved from pending payouts, not yet collected</>}</p>
    <p className="order-meta">Deducted only from your future marketplace payouts. Any remainder carries forward.</p>
    <ul className="form-stack" style={{ listStyle: 'none', padding: 0 }}>{data.fees.map(f => <li key={f.orderId} className="money-row" data-testid={`row-cancel-fee-${f.orderId}`}>
      <span>{f.itemName} · {new Date(f.createdAt).toLocaleDateString()}</span>
      <span>Fee {centsLabel(f.feeCents)} · recovered {centsLabel(f.recoveredCents)}{f.reservedCents > 0 ? ` · reserved ${centsLabel(f.reservedCents)}` : ''}</span>
    </li>)}</ul>
  </section>;
}

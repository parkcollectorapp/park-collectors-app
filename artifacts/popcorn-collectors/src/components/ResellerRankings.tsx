import { Link } from 'wouter';
import { ArrowLeft, Crown, PackageCheck, ShieldCheck, Trophy } from 'lucide-react';
import { useGetResellerRankings, getGetResellerRankingsQueryKey } from '@workspace/api-client-react';
import type { ResellerRank, ResellerRankings } from '@workspace/api-client-react';
import './collector-rankings.css';
import './reseller-rankings.css';

const initials = (name: string) => name.split(/\s+/).filter(Boolean).map(x => x[0]).slice(0, 2).join('').toUpperCase();
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Row({ entry, mine }: { entry: ResellerRank; mine: boolean }) {
  const rank = entry.rank;
  return <li className={`rank-row reseller-row ${mine ? 'rank-row-mine' : ''} ${rank != null && rank <= 3 ? `rank-top rank-top-${rank}` : ''}`} data-testid={`row-reseller-${entry.memberId}`} aria-current={mine ? 'true' : undefined}>
    <span className="rank-number" data-testid={`text-reseller-rank-${entry.memberId}`} aria-label={rank != null ? `Rank ${rank}` : 'Not ranked yet'}>{rank != null && rank <= 3 ? <Crown size={14} aria-hidden="true" /> : null}{rank ?? '–'}</span>
    <span className="rank-avatar" aria-hidden="true">{initials(entry.name)}</span>
    <span className="rank-name"><Link href={`/members/${entry.memberId}`} data-testid={`link-reseller-${entry.memberId}`}>{entry.name}</Link>{mine && <span className="rank-you">You</span>}</span>
    <span className="reseller-sold"><strong data-testid={`text-items-sold-${entry.memberId}`}>{entry.itemsSold}</strong> {entry.itemsSold === 1 ? 'item' : 'items'} sold<small>{plural(entry.completedSales, 'completed order', 'completed orders')}</small></span>
  </li>;
}

export function ResellerRankingsView({ data, isLoading, isError, retry }: { data?: ResellerRankings; isLoading: boolean; isError: boolean; retry: () => void }) {
  if (isLoading) return <div className="loading-grid" aria-label="Loading reseller rankings" data-testid="loading-reseller-rankings"><div className="skeleton skeleton-wide" /><div className="skeleton" /><div className="skeleton" /></div>;
  if (isError || !data) return <div className="empty-panel" role="alert"><ShieldCheck size={26} /><h3 className="story">The sales board is taking a moment</h3><p>We could not open the reseller rankings just now.</p><button className="button-quiet" type="button" onClick={retry} data-testid="button-reseller-rankings-retry">Try again</button></div>;
  const { rankings, yourRank } = data;
  const mineInList = yourRank ? rankings.some(r => r.memberId === yourRank.memberId) : false;
  return <section className="rankings" aria-labelledby="reseller-rankings-title">
    <div className="rank-head"><Trophy size={20} aria-hidden="true" /><div><h2 id="reseller-rankings-title" className="story">Top 50 resellers</h2>
      <p className="rank-note" data-testid="text-reseller-rankings-basis">All-time completed in-app sales: payment and delivery must be confirmed and the seller payout released. Sets count every item actually included. Pending, unpaid, refunded, and canceled orders are not counted. Equal item counts share a rank.</p></div></div>
    {yourRank && !mineInList && <div className="rank-yours surface" data-testid="card-your-reseller-rank">
      <span className="eyebrow">YOUR SALES RANK</span>
      <div className="rank-yours-body">{yourRank.rank != null && yourRank.itemsSold > 0
        ? <><strong className="story">#{yourRank.rank}</strong><span>{plural(yourRank.itemsSold, 'item', 'items')} sold · {plural(yourRank.completedSales, 'completed order', 'completed orders')}</span></>
        : <><strong className="story reseller-unranked">Not ranked yet</strong><span>0 sold</span></>}</div>
      {yourRank.rank != null && yourRank.itemsSold > 0 && <p>You are outside the top 50 for now.</p>}
    </div>}
    {rankings.length
      ? <ol className="rank-list" aria-label="Top 50 resellers by items sold">{rankings.map(r => <Row key={r.memberId} entry={r} mine={r.memberId === yourRank?.memberId} />)}</ol>
      : <div className="empty-panel" data-testid="empty-reseller-rankings"><PackageCheck size={26} /><h3 className="story">No completed sales yet</h3><p>The board fills in as marketplace orders are delivered and completed. Nothing is shown until real sales finish.</p></div>}
  </section>;
}

export function ResellerRankingsPage() {
  const q = useGetResellerRankings({ query: { queryKey: getGetResellerRankingsQueryKey(), refetchInterval: 30_000 } });
  return <>
    <Link href="/listings" className="back-link" data-testid="link-back-marketplace"><ArrowLeft size={16} /> Back to marketplace</Link>
    <div className="title-block reveal"><div><div className="eyebrow">THE COLLECTOR EXCHANGE</div><h1 className="story">Reseller sales leaderboard</h1><p className="intro-copy">Who has sent the most pieces to new homes. Counts only, never prices, collections, or contact details.</p></div></div>
    <ResellerRankingsView data={q.data} isLoading={q.isLoading} isError={q.isError} retry={() => void q.refetch()} />
  </>;
}

import { Link } from 'wouter';
import { ArrowRight, Crown, LockKeyhole, ShieldCheck, Trophy } from 'lucide-react';
import type { CollectorRankingEntry, CollectorRankings } from '@workspace/api-client-react';
import { FoundingBadge } from './Membership';
import './collector-rankings.css';

const pct = (count: number, total: number) => total > 0 ? `${(Math.round(count / total * 1000) / 10).toFixed(1)}%` : '0.0%';
const initials = (name: string) => name.split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase();

function Row({ entry, total, mine }: { entry: CollectorRankingEntry; total: number; mine: boolean }) {
  return <li className={`rank-row ${mine ? 'rank-row-mine' : ''} ${entry.rank <= 3 ? `rank-top rank-top-${entry.rank}` : ''}`} data-testid={`row-rank-${entry.id}`} aria-current={mine ? 'true' : undefined}>
    <span className="rank-number" aria-label={`Rank ${entry.rank}`}>{entry.rank <= 3 ? <Crown size={14} aria-hidden="true" /> : null}{entry.rank}</span>
    <span className="rank-avatar" aria-hidden="true">{initials(entry.name)}</span>
    <span className="rank-name"><Link href={`/members/${entry.id}`} data-testid={`link-rank-${entry.id}`}>{entry.name}</Link>{mine && <span className="rank-you">You</span>}<FoundingBadge show={entry.freeYearMember} compact /></span>
    <span className="rank-count"><strong>{entry.ownedCount}</strong> of {total}</span>
    <span className="rank-pct"><span className="rank-bar" aria-hidden="true"><i style={{ transform: `scaleX(${total ? Math.min(1, entry.ownedCount / total) : 0})` }} /></span>{pct(entry.ownedCount, total)}</span>
  </li>;
}

export function CollectorRankingsView({ data, isLoading, isError, retry }: { data?: CollectorRankings; isLoading: boolean; isError: boolean; retry: () => void }) {
  if (isLoading) return <div className="loading-grid" aria-label="Loading rankings"><div className="skeleton skeleton-wide" /><div className="skeleton" /><div className="skeleton" /></div>;
  if (isError || !data) return <div className="empty-panel" role="alert"><ShieldCheck size={26} /><h3 className="story">The leaderboard is taking a moment</h3><p>We could not open the rankings just now.</p><button className="button-quiet" type="button" onClick={retry} data-testid="button-rankings-retry">Try again</button></div>;
  const { catalogTotal, entries, yourRank } = data;
  const mineInList = entries.some(e => e.id === yourRank.id);
  const sharePrompt = <div className="rank-prompt surface" data-testid="prompt-share-collection"><LockKeyhole size={18} aria-hidden="true" /><div><strong>{yourRank.shareCollection ? 'Invite the cabinet to grow' : 'Your rank is private'}</strong><p>{yourRank.shareCollection ? 'Rankings fill in as more collectors turn on collection sharing.' : 'Only you can see your rank. Turn on collection sharing to appear on the public leaderboard.'}</p></div>{!yourRank.shareCollection && <Link href="/account" className="button-gold" data-testid="link-enable-sharing">Enable sharing <ArrowRight size={15} /></Link>}</div>;
  return <section className="rankings" aria-labelledby="rankings-title">
    <div className="rank-head"><Trophy size={20} aria-hidden="true" /><div><h2 id="rankings-title" className="story">Top Collectors</h2><p className="rank-note" data-testid="text-rankings-basis">Ranked among members who share their collections, not all members. Percent of {catalogTotal} cataloged designs. Ties share a rank.</p></div></div>
    <div className={`rank-yours surface ${yourRank.shareCollection ? '' : 'rank-yours-private'}`} data-testid="card-your-rank">
      <span className="eyebrow">YOUR RANK{yourRank.shareCollection ? '' : ' · PRIVATE'}</span>
      <div className="rank-yours-body"><strong className="story">#{yourRank.rank}</strong><span>{yourRank.ownedCount} of {catalogTotal} · {pct(yourRank.ownedCount, catalogTotal)}</span></div>
      {!yourRank.shareCollection && <p>Only you see this. Calculated among sharing collectors plus you.</p>}
    </div>
    {(!yourRank.shareCollection || entries.length < 3) && sharePrompt}
    {entries.length ? <ol className="rank-list" aria-label="Top 50 sharing collectors">{entries.map(e => <Row key={e.id} entry={e} total={catalogTotal} mine={e.id === yourRank.id} />)}</ol>
      : <div className="empty-panel" data-testid="empty-rankings"><Trophy size={26} /><h3 className="story">No shared collections yet</h3><p>The leaderboard appears once collectors choose to share their cabinets.</p></div>}
    {!mineInList && entries.length > 0 && yourRank.shareCollection && <p className="rank-note">You are outside the top {entries.length}. Keep collecting.</p>}
  </section>;
}

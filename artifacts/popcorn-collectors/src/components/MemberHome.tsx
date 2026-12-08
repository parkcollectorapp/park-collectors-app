import { ArrowRight, Sparkles } from 'lucide-react';
import { Link } from 'wouter';
import './member-home.css';

type Action = { key: string; label: string; detail: string; href: string; character: string };

const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
const characterSrc = (name: string) => `${base}images/home-characters/${name}.webp`;

const actions: Action[] = [
  { key: 'catalog', label: 'Explore collections', detail: 'Browse the catalogs for park collectibles, from popcorn buckets to ice cream buckets.', href: '/catalog', character: 'mickey' },
  { key: 'listings', label: 'Browse marketplace', detail: 'See what fellow members are offering to trade or sell.', href: '/listings', character: 'minnie' },
  { key: 'leaderboard', label: 'See collectors leaderboard', detail: 'Find out who is leading the clubhouse collection count.', href: '/leaderboard', character: 'goofy' },
  { key: 'my-listings', label: 'Check my listings', detail: 'Review, edit, or remove the offers you have posted.', href: '/my-listings', character: 'donald' },
  { key: 'orders', label: 'Check my orders', detail: 'Follow up on the trades and purchases you are part of.', href: '/orders', character: 'pluto' },
  { key: 'account', label: 'Manage my profile', detail: 'Update your collector details and privacy choices.', href: '/account', character: 'stitch' },
];

export function MemberHome({ name }: { name?: string }) {
  const display = name?.trim();
  return (
    <section className="member-home" aria-labelledby="member-home-title" data-testid="member-home">
      <header className="member-home-hero surface reveal">
        <span className="firework firework-one" aria-hidden="true" />
        <span className="firework firework-two" aria-hidden="true" />
        <div className="eyebrow"><Sparkles size={14} aria-hidden="true" /> THE CLUBHOUSE</div>
        <h1 className="story" id="member-home-title" data-testid="text-member-greeting">
          {display ? <>Welcome back, <em>{display}</em></> : 'Welcome back, collector'}
        </h1>
        <h2 id="member-home-question">What would you like to do?</h2>
      </header>
      <ul className="member-home-grid" aria-labelledby="member-home-question">
        {actions.map(({ key, label, detail, href, character }, i) => (
          <li key={key}>
            <Link href={href} className="member-home-link surface" style={{ animationDelay: `${i * 50}ms` }} data-testid={`link-home-${key}`}>
              <span className="member-home-icon" aria-hidden="true">
                <img src={characterSrc(character)} alt="" loading="lazy" decoding="async" data-testid={`img-home-${character}`} />
              </span>
              <span className="member-home-copy">
                <strong className="story">{label}</strong>
                <small>{detail}</small>
              </span>
              <ArrowRight className="member-home-arrow" size={18} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default MemberHome;

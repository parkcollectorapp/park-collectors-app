import { useEffect } from 'react';
import { Link } from 'wouter';
import {
  ArrowRight, BadgeCheck, BellRing, BookOpen, Camera, Crown, EyeOff, Gem,
  ListChecks, RefreshCw, Repeat, Star, Tag, Users,
} from 'lucide-react';
import { useMembershipStatus } from '@/hooks/use-membership';
import './landing-page.css';

const groupUrl = 'https://www.facebook.com/groups/895327649867493';
const groupName = 'Disney Popcorn Bucket Collectors Buy Sale Trade Group';
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');

type Offer =
  | { kind: 'loading' }
  | { kind: 'error' }
  | { kind: 'free'; left: number; limit: number; price: string }
  | { kind: 'paid'; limit: number; price: string };

function useOffer(): { offer: Offer; retry: () => void; fetching: boolean } {
  const q = useMembershipStatus();
  const retry = () => void q.refetch();
  if (q.data) {
    const price = q.data.monthlyPrice || '$4.99';
    const left = Math.max(0, q.data.freeYearSpotsLeft);
    return {
      offer: left > 0 ? { kind: 'free', left, limit: q.data.freeYearLimit, price } : { kind: 'paid', limit: q.data.freeYearLimit, price },
      retry, fetching: q.isFetching,
    };
  }
  return { offer: q.isError ? { kind: 'error' } : { kind: 'loading' }, retry, fetching: q.isFetching };
}

function ctaLabel(offer: Offer) {
  if (offer.kind === 'free') return 'Claim your free-year spot';
  if (offer.kind === 'paid') return 'Join now — choose a membership plan';
  return 'Join the collectors';
}

function JoinCta({ offer, id }: { offer: Offer; id: string }) {
  return <Link href="/sign-up" className="lp-btn lp-btn-gold" data-testid={`link-join-${id}`}>{ctaLabel(offer)} <ArrowRight size={17} aria-hidden="true" /></Link>;
}

function SpotsCounter({ offer, retry, fetching, id }: { offer: Offer; retry: () => void; fetching: boolean; id: string }) {
  if (offer.kind === 'free') return <p className="lp-counter" role="status" data-testid={`text-spots-${id}`}><strong>{offer.left} of {offer.limit}</strong> free-year spots left</p>;
  if (offer.kind === 'paid') return <p className="lp-counter lp-counter-paid" role="status" data-testid={`text-spots-${id}`}>All {offer.limit} free-year spots are claimed. Choose a 10-day free trial then {offer.price}/month, $49.99 for 12 months, or $126 for 36 months.</p>;
  if (offer.kind === 'error') return <p className="lp-counter lp-counter-muted" role="status" data-testid={`text-spots-${id}`}>We couldn't check free-year spots right now. <button type="button" className="lp-retry" onClick={retry} disabled={fetching} data-testid={`button-retry-${id}`}><RefreshCw size={13} aria-hidden="true" /> {fetching ? 'Checking…' : 'Try again'}</button></p>;
  return <p className="lp-counter lp-counter-muted" role="status" aria-live="polite" data-testid={`text-spots-${id}`}><span className="lp-pulse" aria-hidden="true" /> Checking free-year spots…</p>;
}

const features = [
  { icon: BookOpen, title: 'The complete catalog', text: 'Premium buckets released worldwide, in one place — with photos for the designs we have them for.' },
  { icon: Tag, title: 'Original release prices', text: 'Original prices on bucket pages when known, including original currency and tax notes.' },
  { icon: Gem, title: 'Rare facts', text: 'Rare and limited-edition details, shown only where they are actually known.' },
  { icon: Star, title: 'Ratings and market values', text: 'Collector ratings and condition-based market values, wherever a published guide supports them.' },
  { icon: ListChecks, title: 'Checklist and wishlist', text: 'Mark what you own, note what you paid, and keep a running list of the ones still out there.' },
  { icon: Repeat, title: 'Buy, sell and trade', text: 'A marketplace for collectors who already know each other from the group.' },
  { icon: BellRing, title: 'New-design emails', text: 'Email alerts for genuinely new announced designs. Re-releases never trigger an alert.' },
  { icon: EyeOff, title: 'Your privacy choices', text: 'Collections and wishlists are shared with members by default; you can make either private. Contact details stay hidden unless you share them.' },
];

export function LandingPage() {
  const { offer, retry, fetching } = useOffer();
  const { data: membership } = useMembershipStatus();
  const catalogCount = membership?.catalogCount;

  useEffect(() => {
    const prevTitle = document.title;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const created = !meta;
    if (!meta) { meta = document.createElement('meta'); meta.name = 'description'; document.head.appendChild(meta); }
    const prevDesc = meta.content;
    document.title = 'Disney Popcorn Bucket Collectors — Catalog, Checklist & Trading for Premium Buckets';
    meta.content = `The complete collector’s companion for Disney premium popcorn buckets: ${catalogCount == null ? 'a worldwide catalog' : `a ${catalogCount}-bucket worldwide catalog`}, original prices, checklist, wishlist and trading. First 50 Members get the app FREE for the 1st year; after that choose monthly, annual, or three-year membership.`;
    return () => { document.title = prevTitle; if (created) meta?.remove(); else if (meta) meta.content = prevDesc; };
  }, [catalogCount]);

  const price = offer.kind === 'free' || offer.kind === 'paid' ? offer.price : '$4.99';

  return <div className="lp">
    {/* 1 HERO */}
    <section className="lp-hero" aria-labelledby="lp-title">
      <div className="lp-hero-sky" aria-hidden="true"><i className="lp-fw lp-fw-a" /><i className="lp-fw lp-fw-b" /><i className="lp-fw lp-fw-c" /></div>
      <img className="lp-logo" src={`${basePath}/collectors-logo.png`} alt="Disney Popcorn Bucket Collectors logo with fireworks, a castle and popcorn buckets" fetchPriority="high" />
      <h1 id="lp-title" className="story lp-title">Disney Popcorn Bucket Collectors</h1>
      <p className="lp-pitch">The complete collector’s companion for Disney premium popcorn buckets</p>
      <div className="lp-hero-actions">
        <JoinCta offer={offer} id="hero" />
        <Link href="/sign-in" className="lp-btn lp-btn-quiet" data-testid="link-signin-hero">Sign in</Link>
      </div>
      <SpotsCounter offer={offer} retry={retry} fetching={fetching} id="hero" />
      {offer.kind === 'paid' && <p className="lp-sub-line">Choose monthly with a 10-day free trial, one year upfront, or three years upfront.</p>}
    </section>

    {/* 2 FEATURES */}
    <section className="lp-section" aria-labelledby="lp-features">
      <div className="lp-head"><p className="lp-eyebrow">What's inside</p><h2 id="lp-features" className="story">Everything your collection needs</h2></div>
      <ul className="lp-features">
        {features.map(({ icon: Icon, title, text }, i) => <li key={title} className={`lp-feature ${i === 0 ? 'lp-feature-lead' : ''}`}>
          <span className="lp-feature-icon" aria-hidden="true">{i === 0 ? <Camera size={20} /> : <Icon size={20} />}</span>
          <h3>{title}</h3><p>{i === 0 && catalogCount != null ? `All ${catalogCount} premium buckets released worldwide, in one place — with photos for the designs we have them for.` : text}</p>
          {i === 0 && catalogCount != null && <span className="lp-big-num" aria-hidden="true">{catalogCount}</span>}
        </li>)}
      </ul>
    </section>

    {/* 3 HOW IT WORKS */}
    <section className="lp-section" aria-labelledby="lp-how">
      <div className="lp-head"><p className="lp-eyebrow">Three steps</p><h2 id="lp-how" className="story">How it works</h2></div>
      <ol className="lp-steps">
        <li><span className="lp-step-n" aria-hidden="true">1</span><h3>Join the Facebook group</h3><p>Membership in the <strong>{groupName}</strong> is required. It is where the trading trust lives.</p><a href={groupUrl} target="_blank" rel="noreferrer" className="lp-link" data-testid="link-group-steps">Open the group on Facebook <ArrowRight size={14} aria-hidden="true" /></a></li>
        <li><span className="lp-step-n" aria-hidden="true">2</span><h3>Create your account</h3><p>Sign up with the email you want new-design alerts sent to. It takes about a minute.</p><Link href="/sign-up" className="lp-link" data-testid="link-signup-steps">Go to sign-up <ArrowRight size={14} aria-hidden="true" /></Link></li>
        <li><span className="lp-step-n" aria-hidden="true">3</span><h3>Track, value, trade</h3><p>Check off what you own, see what it is worth where guides exist, and trade with people you know.</p></li>
      </ol>
    </section>

    {/* 4 PRICING */}
    <section className="lp-section" aria-labelledby="lp-pricing">
      <div className="lp-head"><p className="lp-eyebrow">Membership</p><h2 id="lp-pricing" className="story">The same full access, with flexible plans</h2>
        <p className="lp-lede">First 50 Members get the app FREE for the 1st year. After the free year, or for members joining after the first 50, choose monthly, annual, or three-year access.</p></div>
      <div className="lp-prices">
        <article className={`lp-price lp-price-founder ${offer.kind === 'paid' ? 'is-closed' : ''}`} aria-labelledby="lp-plan-founder">
          <span className="lp-badge"><Crown size={13} aria-hidden="true" /> First 50 Members</span>
          <h3 id="lp-plan-founder">Free first year</h3>
          <p className="lp-amount">$0 <small>for the 1st year</small></p>
          <p>Full access for 12 months from enrollment. After that, choose a 10-day free trial then $4.99/month, $49.99 for one year, or $126 for three years.</p>
          <SpotsCounter offer={offer} retry={retry} fetching={fetching} id="pricing" />
        </article>
        <article className="lp-price" aria-labelledby="lp-plan-monthly">
          <span className="lp-badge lp-badge-quiet"><BadgeCheck size={13} aria-hidden="true" /> Monthly</span>
          <h3 id="lp-plan-monthly">Try it free for 10 days</h3>
          <p className="lp-amount">$4.99 <small>/month after trial</small></p>
          <p>Enter a card to start. You will be charged after 10 days, then monthly. Cancel before the trial ends to avoid a charge.</p>
        </article>
        <article className="lp-price" aria-labelledby="lp-plan-annual">
          <span className="lp-badge lp-badge-quiet"><BadgeCheck size={13} aria-hidden="true" /> One payment</span>
          <h3 id="lp-plan-annual">One year upfront</h3>
          <p className="lp-amount">$49.99 <small>/12 months</small></p>
          <p>Full access for one year from payment. No recurring charge.</p>
        </article>
        <article className="lp-price" aria-labelledby="lp-plan-three-year">
          <span className="lp-badge lp-badge-quiet"><BadgeCheck size={13} aria-hidden="true" /> Best value</span>
          <h3 id="lp-plan-three-year">Three years upfront</h3>
          <p className="lp-amount">$126 <small>/36 months</small></p>
          <p>Full access for three years from payment. No recurring charge.</p>
        </article>
      </div>
      <div className="lp-center"><JoinCta offer={offer} id="pricing" /></div>
    </section>

    {/* 5 FAQ */}
    <section className="lp-section lp-faq-wrap" aria-labelledby="lp-faq">
      <div className="lp-head"><p className="lp-eyebrow">Fair questions</p><h2 id="lp-faq" className="story">FAQ</h2></div>
      <div className="lp-faq">
        <details><summary>Why do I need to be in the Facebook group?</summary><p>Trading only works when people trust each other. Tying the app to the {groupName} means the collectors you buy from, sell to and trade with are part of a community with its own history and reputation. The app cannot verify group membership for you, so we ask you to join first.</p></details>
        <details><summary>What happens to my email and data?</summary><p>We never sell, rent or share your information with anyone for their marketing. Collections and wishlists are shared with signed-in members by default; either can be made private in your account settings. Contact details stay hidden unless you opt in. To run the app we use a few service providers that process data only to do their job: Clerk for sign-in, Stripe for payments and Resend for email. Details are in the <Link href="/privacy">Privacy Policy</Link>.</p></details>
        <details><summary>What if I miss a free-year spot?</summary><p>Choose a 10-day free trial followed by {price}/month, $49.99 for 12 months, or $126 for 36 months. The monthly trial requires a card and charges after day 10 unless canceled.</p></details>
        <details><summary>What happens after my free year?</summary><p>Your free year runs for 12 months from your original enrollment date. After it ends, choose a 10-day free trial followed by monthly billing, or pay upfront for one or three years. Your profile and collection stay saved if you do not subscribe.</p></details>
        <details><summary>Can I cancel anytime?</summary><p>Yes. Cancel whenever you like from your account. Your collection data stays in your account.</p></details>
      </div>
    </section>

    {/* 6 FINAL CTA */}
    <section className="lp-final" aria-labelledby="lp-final-title">
      <h2 id="lp-final-title" className="story">Your shelf is waiting.</h2>
      <SpotsCounter offer={offer} retry={retry} fetching={fetching} id="final" />
      <div className="lp-hero-actions"><JoinCta offer={offer} id="final" /><a href={groupUrl} target="_blank" rel="noreferrer" className="lp-btn lp-btn-quiet" data-testid="link-group-final">Join the Facebook group</a></div>
    </section>
    <footer id="lp-footer" className="lp-footer">
      <nav aria-label="Landing page footer"><Link href="/privacy" data-testid="link-privacy-footer">Privacy Policy</Link><Link href="/sign-in">Sign in</Link><a href={groupUrl} target="_blank" rel="noreferrer">Facebook group</a></nav>
      <p><Users size={13} aria-hidden="true" /> An independent fan community, not affiliated with Disney.</p>
    </footer>
  </div>;
}

import { useEffect } from 'react';
import { Link } from 'wouter';
import {
  ArrowRight, BadgeCheck, BellRing, BookOpen, Camera, Crown, EyeOff, Gem,
  ListChecks, Repeat, Star, Tag, Users,
} from 'lucide-react';
import { useMembershipStatus } from '@/hooks/use-membership';
import './landing-page.css';

const groupUrl = 'https://www.facebook.com/groups/895327649867493';
const groupName = 'Disney Popcorn Bucket Collectors Buy Sale Trade Group';
const basePath = import.meta.env.BASE_URL.replace(/\/$/, '');

function JoinCta({ id }: { id: string }) {
  return <Link href="/sign-up" className="lp-btn lp-btn-gold" data-testid={`link-join-${id}`}>Join for free <ArrowRight size={17} aria-hidden="true" /></Link>;
}

function SpotsCounter({ id }: { id: string }) {
  return <p className="lp-counter" data-testid={`text-spots-${id}`}>Free for everyone — no subscription or credit card required.</p>;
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
  const { data: membership } = useMembershipStatus();
  const catalogCount = membership?.catalogCount;

  useEffect(() => {
    const prevTitle = document.title;
    let meta = document.querySelector<HTMLMetaElement>('meta[name="description"]');
    const created = !meta;
    if (!meta) { meta = document.createElement('meta'); meta.name = 'description'; document.head.appendChild(meta); }
    const prevDesc = meta.content;
    document.title = 'The Park Collectors App — Catalog, Checklist & Trading';
    meta.content = `The Park Collectors App helps you catalog, value, and trade park-day collectibles, including popcorn buckets, pins, Loungefly, sippers, medallions, and ears. ${catalogCount == null ? 'Explore the worldwide catalog' : `Explore all ${catalogCount} cataloged designs`}. Free membership for everyone. Marketplace seller fees apply.`;
    return () => { document.title = prevTitle; if (created) meta?.remove(); else if (meta) meta.content = prevDesc; };
  }, [catalogCount]);


  return <div className="lp">
    {/* 1 HERO */}
    <section className="lp-hero" aria-labelledby="lp-title">
      <div className="lp-hero-sky" aria-hidden="true"><i className="lp-fw lp-fw-a" /><i className="lp-fw lp-fw-b" /><i className="lp-fw lp-fw-c" /></div>
      <img className="lp-logo" src={`${basePath}/collectors-logo.png`} alt="The Park Collectors App logo with fireworks, a castle and park collectibles" fetchPriority="high" />
      <h1 id="lp-title" className="story lp-title">The Park Collectors App</h1>
      <p className="lp-pitch">The complete collector’s companion for park-day keepsakes</p>
      <div className="lp-hero-actions">
        <JoinCta id="hero" />
        <Link href="/sign-in" className="lp-btn lp-btn-quiet" data-testid="link-signin-hero">Sign in</Link>
      </div>
      <SpotsCounter id="hero" />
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
      <div className="lp-head"><p className="lp-eyebrow">Membership</p><h2 id="lp-pricing" className="story">Free for every collector</h2>
        <p className="lp-lede">Enjoy the app without a membership charge. Marketplace seller fees still apply when you sell.</p></div>
      <div className="lp-prices">
        <article className="lp-price lp-price-founder" aria-labelledby="lp-plan-founder">
          <span className="lp-badge"><Crown size={13} aria-hidden="true" /> All members</span>
          <h3 id="lp-plan-founder">Free membership</h3>
          <p className="lp-amount">$0 <small>membership fees</small></p>
          <p>Track your collections, build wishlists, message members, and browse every catalog. No trial, card, or paid plan required.</p>
          <SpotsCounter id="pricing" />
        </article>
        <article className="lp-price" aria-labelledby="lp-plan-marketplace">
          <span className="lp-badge lp-badge-quiet"><BadgeCheck size={13} aria-hidden="true" /> Marketplace</span>
          <h3 id="lp-plan-marketplace">Seller fees only</h3>
          <p>Existing marketplace platform and processing fees are deducted from seller proceeds. Review your itemized fee summary when creating a listing.</p>
        </article>
      </div>
      <div className="lp-center"><JoinCta id="pricing" /></div>
    </section>

    {/* 5 FAQ */}
    <section className="lp-section lp-faq-wrap" aria-labelledby="lp-faq">
      <div className="lp-head"><p className="lp-eyebrow">Fair questions</p><h2 id="lp-faq" className="story">FAQ</h2></div>
      <div className="lp-faq">
        <details><summary>Why do I need to be in the Facebook group?</summary><p>Trading only works when people trust each other. Tying the app to the {groupName} means the collectors you buy from, sell to and trade with are part of a community with its own history and reputation. The app cannot verify group membership for you, so we ask you to join first.</p></details>
        <details><summary>What happens to my email and data?</summary><p>We never sell, rent or share your information with anyone for their marketing. Collections and wishlists are shared with signed-in members by default; either can be made private in your account settings. Contact details stay hidden unless you opt in. To run the app we use a few service providers that process data only to do their job: Clerk for sign-in, Stripe for payments and Resend for email. Details are in the <Link href="/privacy">Privacy Policy</Link>.</p></details>
        <details><summary>Does membership cost anything?</summary><p>No. The app is free for everyone, with no trial, expiration, or subscription.</p></details>
        <details><summary>When do fees apply?</summary><p>Only marketplace sellers pay the existing platform and payment-processing fees. Buyers still pay their item price and shipping at checkout.</p></details>
      </div>
    </section>

    {/* 6 FINAL CTA */}
    <section className="lp-final" aria-labelledby="lp-final-title">
      <h2 id="lp-final-title" className="story">Your shelf is waiting.</h2>
      <SpotsCounter id="final" />
      <div className="lp-hero-actions"><JoinCta id="final" /><a href={groupUrl} target="_blank" rel="noreferrer" className="lp-btn lp-btn-quiet" data-testid="link-group-final">Join the Facebook group</a></div>
    </section>
    <footer id="lp-footer" className="lp-footer">
      <nav aria-label="Landing page footer"><Link href="/privacy" data-testid="link-privacy-footer">Privacy Policy</Link><Link href="/sign-in">Sign in</Link><a href={groupUrl} target="_blank" rel="noreferrer">Facebook group</a></nav>
      <p><Users size={13} aria-hidden="true" /> An independent fan community, not affiliated with Disney.</p>
    </footer>
  </div>;
}

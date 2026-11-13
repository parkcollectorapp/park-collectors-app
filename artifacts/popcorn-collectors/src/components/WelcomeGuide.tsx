import { useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { BookOpen, CalendarClock, Heart, Info, Laptop, Mail, MessageCircle, Monitor, Search, ShieldCheck, Smartphone, Sparkles, Store, Tablet, Users, UserCog, Wifi } from 'lucide-react';
import './WelcomeGuide.css';

export interface WelcomeGuideProps { welcomeMessage?: string; onContinue: () => void; isSaving?: boolean; error?: string; revisit?: boolean; }

const features: { icon: ReactNode; title: string; items: string[]; wide?: boolean }[] = [
  { icon: <Search size={20} />, title: 'The catalog', items: [
    'Buckets are grouped by character so every design sits with its family.',
    'Search by text, then narrow with filters for year, destination, park, character, season and festival.'] },
  { icon: <BookOpen size={20} />, title: 'Bucket pages', items: [
    'Photos and release history for each design.',
    'Original price and a rare fact where one is known.',
    'Guide ratings and condition values on buckets where they are available - not every bucket has them yet.'] },
  { icon: <Heart size={20} />, title: 'Your collection & wishlist', items: [
    'Check off buckets you own and record the price you paid, where you bought it and your memories.',
    'Keep a wishlist of the designs you are still hunting.'] },
  { icon: <Store size={20} />, title: 'Member marketplace', items: [
    'Buy, sell or trade with fellow members. Use catalog details to identify a bucket, then upload your own photos of the item you are listing.',
    'Sellers set up payouts; shipping is calculated and delivery is confirmed.'] },
  { icon: <CalendarClock size={20} />, title: 'Upcoming designs', items: [
    'See new designs on the horizon.',
    'Opt in to email alerts for brand-new designs (rereleases are not included).'] },
  { icon: <Users size={20} />, title: 'Collectors', items: [
    'Browse fellow collectors and shared wishlists.',
    'See how shared collections compare in Top Collectors.',
    'Choose what you share with collection-sharing settings, or keep things private.'] },
  { icon: <MessageCircle size={20} />, title: 'Messages', items: [
    'Private conversations with other members.',
    'Block or report anyone who makes you uncomfortable.'] },
  { icon: <UserCog size={20} />, title: 'Account', items: [
    'Manage your preferences, email alerts and privacy in one place.',
    'Reseller accounts also get a role-specific dashboard for inventory tools.'] },
  { icon: <ShieldCheck size={20} />, title: 'Contributing to the guide', wide: true, items: [
    'Members can submit information and photos. Every contribution is reviewed and must be approved by the owner before it appears.'] },
];

type Platform = 'iphone' | 'android' | 'desktop';
const tabs: { id: Platform; label: string; icon: ReactNode }[] = [
  { id: 'iphone', label: 'iPhone & iPad', icon: <Tablet size={15} /> },
  { id: 'android', label: 'Android', icon: <Smartphone size={15} /> },
  { id: 'desktop', label: 'Computer', icon: <Laptop size={15} /> },
];

export function InstallInstructions({ platform }: { platform: Platform }) {
  if (platform === 'iphone') return <>
    <h3 className="story">iPhone & iPad (Safari)</h3>
    <ol>
      <li>Open the published app address in <strong>Safari</strong>.</li>
      <li>Tap the <strong>Share</strong> button (square with an upward arrow).</li>
      <li>Scroll down the Share sheet and tap <strong>Add to Home Screen</strong>.</li>
      <li>If shown, leave <strong>Open as Web App</strong> turned on.</li>
      <li>Tap <strong>Add</strong>. The icon appears on your Home Screen.</li>
    </ol>
  </>;
  if (platform === 'android') return <>
    <h3 className="story">Android (Chrome)</h3>
    <ol>
      <li>Open the published app address in <strong>Chrome</strong>.</li>
      <li>Tap the <strong>three dots</strong> menu in the top corner.</li>
      <li>Tap <strong>Add to home screen</strong>.</li>
      <li>Choose <strong>Install</strong>, or <strong>Create shortcut</strong> if that is what is offered.</li>
    </ol>
  </>;
  return <>
    <h3 className="story">Windows & Mac computers</h3>
    <h4>Chrome</h4>
    <ol>
      <li>Click the install icon in the address bar, or</li>
      <li>open the menu, then <strong>Cast, save and share</strong> &gt; <strong>Install page as app</strong>.</li>
      <li>Confirm <strong>Install</strong> when prompted.</li>
    </ol>
    <h4>Microsoft Edge</h4>
    <ol><li>Open the menu, then <strong>Apps</strong> &gt; <strong>Install this site as an app</strong>.</li></ol>
    <h4>Safari on macOS Sonoma or later</h4>
    <ol><li>Choose <strong>File</strong> &gt; <strong>Add to Dock</strong>, then confirm <strong>Add</strong>.</li></ol>
    <p>On Windows, use the installed app’s desktop shortcut or pin it from Start. On Mac, keep it in your Dock.</p>
    <h4>Other browsers</h4>
    <p>If your browser does not offer an install option, use Chrome or Edge with the steps above, or bookmark the page or create a desktop shortcut.</p>
  </>;
}

export function WelcomeGuide({ welcomeMessage, onContinue, isSaving = false, error, revisit = false }: WelcomeGuideProps) {
  const [platform, setPlatform] = useState<Platform>('iphone');
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent, i: number) => {
    let n = -1;
    if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
    else if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = tabs.length - 1;
    if (n < 0) return;
    e.preventDefault(); setPlatform(tabs[n].id); refs.current[n]?.focus();
  };
  const label = isSaving ? 'Saving…' : revisit ? 'Go to catalog' : 'Finish tour & open the app';

  return <div className="wg reveal" data-testid="welcome-guide">
    <section className="hero-cabinet wg-hero" style={{ display: 'block', minHeight: 0 }} aria-labelledby="wg-title">
      <span className="firework firework-one" aria-hidden="true" />
      <span className="firework firework-two" aria-hidden="true" />
      <span className="eyebrow"><Sparkles size={13} /> {revisit ? 'App tour' : 'Welcome, new member'}</span>
      <h1 id="wg-title" className="story">Your tour of the <em>collectors' kingdom</em></h1>
      <p>Here is everything you can do in The Park Collectors App, and how to keep the app one tap away on your phone or computer.</p>
      {welcomeMessage && <p className="wg-message" data-testid="text-welcome-message">{welcomeMessage}</p>}
    </section>

    <div className="sparkle-divider" aria-hidden="true">✦</div>

    <section aria-labelledby="wg-features">
      <div className="wg-section-title">
        <span className="eyebrow"><BookOpen size={13} /> What awaits you</span>
        <h2 id="wg-features" className="story">The grand tour</h2>
      </div>
      <div className="wg-features" style={{ marginTop: 16 }}>
        {features.map((f, i) => <article key={f.title} className={`surface wg-feature${f.wide ? ' wg-feature-wide' : ''}`} data-testid={`card-feature-${i}`}>
          <div className="wg-feature-head"><span className="empty-icon" style={{ margin: 0, flex: 'none' }}>{f.icon}</span><h3 className="story">{f.title}</h3></div>
          <ul>{f.items.map(t => <li key={t}>{t}</li>)}</ul>
        </article>)}
      </div>
    </section>

    <div className="gold-line" aria-hidden="true" />

    <section aria-labelledby="wg-install">
      <div className="wg-section-title">
        <span className="eyebrow"><Monitor size={13} /> Keep it close</span>
        <h2 id="wg-install" className="story">Add the app to your device</h2>
        <p>Open the published app address in Safari, Chrome or Edge - not inside the Facebook or Instagram in-app browser. Choose your device:</p>
      </div>
      <div className="wg-tabs" role="tablist" aria-label="Choose your device">
        {tabs.map((t, i) => <button key={t.id} ref={el => { refs.current[i] = el; }} type="button" role="tab" className="wg-tab"
          id={`wg-tab-${t.id}`} aria-controls={`wg-panel-${t.id}`} aria-selected={platform === t.id} tabIndex={platform === t.id ? 0 : -1}
          onClick={() => setPlatform(t.id)} onKeyDown={e => onKey(e, i)} data-testid={`tab-install-${t.id}`}>
          {t.icon}{t.label}
        </button>)}
      </div>
      <div className="surface wg-panel" role="tabpanel" id={`wg-panel-${platform}`} aria-labelledby={`wg-tab-${platform}`} tabIndex={0} data-testid="panel-install">
        <InstallInstructions platform={platform} />
        <div className="wg-notes">
          <div className="community-note surface"><Info size={16} /> The installed icon or shortcut opens this same app and your same account - nothing separate to sign up for.</div>
          <div className="community-note surface"><Store size={16} /> No App Store or Play Store download is needed. Menu names can vary a little between browser versions.</div>
          <div className="community-note surface"><Wifi size={16} /> An internet connection is required to use the app.</div>
        </div>
      </div>
    </section>

    <section className="surface wg-footer" aria-label="Finish tour">
      <p><Mail size={14} style={{ verticalAlign: '-2px', marginRight: 6, color: '#e8cd79' }} />Revisit this tour from Account &amp; privacy → App guide &amp; installation instructions.</p>
      {error && <p role="alert" className="form-error" data-testid="text-welcome-error">{error}</p>}
      <button type="button" className="button-gold wg-continue" onClick={onContinue} disabled={isSaving} aria-busy={isSaving} data-testid="button-welcome-continue">{label}</button>
    </section>
  </div>;
}

export default WelcomeGuide;

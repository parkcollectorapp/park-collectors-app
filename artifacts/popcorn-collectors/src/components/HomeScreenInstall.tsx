import { useState } from 'react';
import { Smartphone, X } from 'lucide-react';
import { InstallInstructions } from './WelcomeGuide';
import './HomeScreenInstall.css';

function isInstalled() {
  return window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function wasDismissed(memberId: string) {
  try { return localStorage.getItem(`home-screen-tip:${memberId}`) === 'dismissed'; }
  catch { return false; }
}

export function HomeScreenInstall({ memberId, permanent = false }: { memberId: string; permanent?: boolean }) {
  const [dismissed, setDismissed] = useState(() => wasDismissed(memberId));
  const [expanded, setExpanded] = useState(permanent);
  if (!permanent && (dismissed || isInstalled())) return null;
  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(`home-screen-tip:${memberId}`, 'dismissed'); }
    catch { /* Dismiss for this visit even when browser storage is unavailable. */ }
  };
  return <section className="surface home-screen-install" aria-label="Install on your phone">
    <div className="home-screen-install-heading">
      <Smartphone size={24} aria-hidden="true" />
      <div>
        <h2 className="story">{permanent ? 'Install on your phone' : 'Add The Park Collectors App to your Home Screen'}</h2>
        <p>Keep your collection one tap away. No app store download needed.</p>
      </div>
      {!permanent && <button type="button" className="button-quiet" aria-label="Dismiss Home Screen tip" onClick={dismiss}><X size={18} /></button>}
    </div>
    {!permanent && <button type="button" className="button-gold" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
      {expanded ? 'Hide instructions' : 'Show iPhone & Android instructions'}
    </button>}
    {expanded && <div className="home-screen-install-content">
      <p>Open this app in Safari on iPhone or Chrome on Android—not inside Facebook or Instagram. If you are in an in-app browser, choose its option to open in your browser first.</p>
      <div className="home-screen-install-devices">
        <div><InstallInstructions platform="iphone" /></div>
        <div><InstallInstructions platform="android" /></div>
      </div>
      <p>Android may show “Install app” instead of “Add to home screen.” If iPhone’s option is missing, check “Edit Actions” in the Share sheet. Menu names vary by browser version.</p>
      <p>The icon opens this same app and account. An internet connection is required. You can always find these instructions under Member Account → Install on your phone.</p>
    </div>}
  </section>;
}

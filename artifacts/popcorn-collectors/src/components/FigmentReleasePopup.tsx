import { useEffect, useState } from 'react';
import { useAuth } from '@clerk/react';
import { Link } from 'wouter';
import { X } from 'lucide-react';
import './figment-release-popup.css';

// One-day login popup announcing the Figment Festival of the Arts popcorn
// bucket preorder. Shows only on POPUP_DATE (America/New_York), only to
// signed-in users, and only once per user (localStorage flag keyed by the
// Clerk user id). After Dec 30, 2026 ET the date gate closes on its own —
// no deploy is needed to turn it off. To remove it entirely, delete this
// component, figment-release-popup.css, its test, and the two references
// in App.tsx (the import and the <FigmentReleasePopup /> mount).
const POPUP_DATE = '2026-12-30';
const BUCKET_PATH = '/bucket/auto-buckets-ad49a9a8c716b177887fe6d7';
const BUCKET_IMAGE_URL =
  'https://disneyparksblog.com/app/uploads/2026/12/Figment-Bucket-Festival-of-the-Arts-1620x1080.png';
const SEEN_KEY_PREFIX = 'park-collectors:figment-fota-2027-popup:v1:';

function easternDateKey(date: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function hasSeen(key: string): boolean {
  try {
    return window.localStorage.getItem(key) === '1';
  } catch {
    return false;
  }
}

function markSeen(key: string) {
  try {
    window.localStorage.setItem(key, '1');
  } catch {
    // Storage unavailable (private mode, etc.) — the popup simply stays
    // limited to this page session instead of repeating on every view.
  }
}

export function FigmentReleasePopup() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !userId) return;
    if (easternDateKey(new Date()) !== POPUP_DATE) return;
    const seenKey = `${SEEN_KEY_PREFIX}${userId}`;
    if (hasSeen(seenKey)) return;
    // Mark seen at show time so reloads and navigation never re-pop it.
    markSeen(seenKey);
    setOpen(true);
  }, [isLoaded, isSignedIn, userId]);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open ]);

  if (!open) return null;

  const close = () => setOpen(false);

  return (
    <div
      className="frp-backdrop"
      data-testid="figment-popup-backdrop"
      onClick={event => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <section className="frp-dialog" role="dialog" aria-modal="true" aria-labelledby="frp-title" data-testid="dialog-figment-release">
        <button type="button" className="frp-close" aria-label="Dismiss announcement" onClick={close} data-testid="button-figment-close">
          <X size={18} aria-hidden="true" />
        </button>
        <img
          className="frp-art"
          src={BUCKET_IMAGE_URL}
          alt="Figment Popcorn Bucket — Figment holding a TV remote, eating from a striped popcorn bucket, with a rainbow strap"
        />
        <div className="frp-content">
          <p className="frp-eyebrow">🍿 NEW RELEASE — EPCOT FESTIVAL OF THE ARTS 2027</p>
          <h1 className="story" id="frp-title">The Figment Popcorn Bucket Is Here!</h1>
          <p className="frp-copy">
            Figment's brand-new popcorn bucket lands at EPCOT's International Festival of the Arts
            on <strong>January 15, 2027</strong> — and we're <strong>taking preorders now</strong>.
            Reserve yours today for <strong>$60</strong> and skip the festival-day scramble.
          </p>
          <Link className="button-gold frp-cta" href={BUCKET_PATH} onClick={close} data-testid="link-figment-preorder">
            Preorder yours — $60
          </Link>
          <button type="button" className="button-quiet frp-dismiss" onClick={close} data-testid="button-figment-dismiss">
            Maybe later
          </button>
        </div>
      </section>
    </div>
  );
}

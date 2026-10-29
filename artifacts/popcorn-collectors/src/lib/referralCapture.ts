export const REFERRAL_STORAGE_KEY = 'collector-referral-code';
export const REFERRAL_MAX_LENGTH = 40;

export function normaliseReferralCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, REFERRAL_MAX_LENGTH);
}

export function readReferralCode(): string {
  try { return normaliseReferralCode(sessionStorage.getItem(REFERRAL_STORAGE_KEY) ?? ''); } catch { return ''; }
}

/** Stores the code (or removes it when blank). Used for user edits. */
export function writeReferralCode(code: string) {
  const value = normaliseReferralCode(code);
  try {
    if (value) sessionStorage.setItem(REFERRAL_STORAGE_KEY, value);
    else sessionStorage.removeItem(REFERRAL_STORAGE_KEY);
  } catch { /* storage unavailable: the visible field still carries the code */ }
}

/** Only call after a brand-new profile was saved successfully. */
export function clearReferralCode() {
  try { sessionStorage.removeItem(REFERRAL_STORAGE_KEY); } catch { /* ignore */ }
}

/** First-touch capture of ?ref= from the launch URL; never overwrites an existing capture. */
export function captureReferralFromSearch(search: string): string {
  const existing = readReferralCode();
  if (existing) return existing;
  let incoming = '';
  try { incoming = normaliseReferralCode(new URLSearchParams(search).get('ref') ?? ''); } catch { incoming = ''; }
  if (incoming) writeReferralCode(incoming);
  return incoming;
}

export function referralShareLink(origin: string, basePath: string, code: string) {
  return `${origin}${basePath.replace(/\/$/, '')}/?ref=${encodeURIComponent(code)}`;
}

/** Returns true when copied; false means the caller should show the manual-copy fallback. */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(text); return true; }
  } catch { /* fall through */ }
  try {
    const area = document.createElement('textarea');
    area.value = text; area.setAttribute('readonly', ''); area.style.position = 'fixed'; area.style.opacity = '0';
    document.body.appendChild(area); area.select();
    const ok = typeof document.execCommand === 'function' && document.execCommand('copy');
    document.body.removeChild(area);
    return Boolean(ok);
  } catch { return false; }
}

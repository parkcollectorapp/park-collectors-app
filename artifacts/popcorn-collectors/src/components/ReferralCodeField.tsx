import { useState } from 'react';
import { REFERRAL_MAX_LENGTH, readReferralCode, writeReferralCode } from '@/lib/referralCapture';
import './referrals.css';

/** Optional referral code for brand-new profiles only. Edits persist to session storage so a failed submit never loses the code. */
export function ReferralCodeField({ onChange }: { onChange?: (code: string) => void }) {
  const [value, setValue] = useState(readReferralCode);
  const update = (next: string) => { setValue(next); writeReferralCode(next); onChange?.(next.trim()); };
  return <div className="referral-field">
    <label>Referral code <span className="referral-optional">(optional)</span>
      <span className="referral-field-row">
        <input className="input-night" data-testid="input-referral-code" value={value} maxLength={REFERRAL_MAX_LENGTH} autoComplete="off" spellCheck={false} onChange={e => update(e.target.value)} placeholder="From a fellow Collector's link" />
        {value && <button type="button" className="text-button" data-testid="button-remove-referral" onClick={() => update('')}>Remove</button>}
      </span>
    </label>
    <p className="referral-hint">Only used when your new profile is created. It never changes your membership type or price.</p>
  </div>;
}

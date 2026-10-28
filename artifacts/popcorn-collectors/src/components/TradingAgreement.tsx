import { TRADING_POLICY_TEXT, TRADING_POLICY_VERSION, validTradingAgreement, type TradingAgreementInput } from '@workspace/api-zod/trading-policy';

export { TRADING_POLICY_VERSION, validTradingAgreement };
export type { TradingAgreementInput };

export function TradingAgreement({ value, onChange }: {
  value: TradingAgreementInput;
  onChange: (value: TradingAgreementInput) => void;
}) {
  return <section className="trading-agreement" aria-labelledby="trading-policy-title">
    <h2 id="trading-policy-title" className="story">Trust, Honesty &amp; Fair Trading Policy</h2>
    <p>Please read the full policy, check the agreement, and type your full name to sign.</p>
    <div tabIndex={0} role="region" aria-label="Full trading policy" style={{
      maxHeight: '22rem', overflowY: 'auto', whiteSpace: 'pre-wrap',
      border: '1px solid #b99a55', borderRadius: '12px', padding: '1rem',
      lineHeight: 1.65, marginBottom: '1rem',
    }}>{TRADING_POLICY_TEXT}</div>
    <label className="confirm-check">
      <input type="checkbox" required checked={value.tradingPolicyAccepted === true}
        onChange={e => onChange({ ...value, tradingPolicyAccepted: e.target.checked, tradingPolicyVersion: TRADING_POLICY_VERSION })} />
      <span>I have read and agree to the Trust, Honesty &amp; Fair Trading Policy.</span>
    </label>
    <label>Full name — electronic signature
      <input className="input-night" required minLength={2} maxLength={120} autoComplete="name"
        value={value.tradingPolicySignature ?? ''}
        onChange={e => onChange({ ...value, tradingPolicySignature: e.target.value, tradingPolicyVersion: TRADING_POLICY_VERSION })} />
    </label>
    <p className="auth-footnote">By checking the box and typing your full name, you electronically sign this agreement. Your signature, the policy version, and the acceptance date will be recorded privately with your membership.</p>
  </section>;
}

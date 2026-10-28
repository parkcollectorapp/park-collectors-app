import { TERMS_DOCUMENTS, TERMS_VERSION, ARBITRATION_VERSION, LEGAL_EMAIL, LEGAL_MAILING_ADDRESS, validMembershipTerms, type MembershipTermsInput } from '@workspace/api-zod/membership-terms';
import './membership-terms.css';
export { TERMS_VERSION as TRADING_POLICY_VERSION, validMembershipTerms as validTradingAgreement };
export type TradingAgreementInput = MembershipTermsInput;

export function LegalContacts() {
  return <aside className="legal-contacts">
    <h3 className="story">Legal notices &amp; arbitration opt-outs</h3>
    <p>{LEGAL_MAILING_ADDRESS}<br /><a className="text-link" href={`mailto:${LEGAL_EMAIL}`}>{LEGAL_EMAIL}</a></p>
    <p>You may opt out of arbitration within 30 days after first accepting these terms. Include your account email and clearly state that you elect to opt out of the Arbitration Agreement and Class Action Waiver. You may also record a written opt-out on this app’s <a className="text-link" href={`${import.meta.env.BASE_URL}terms`}>Terms &amp; agreements page</a>. Opting out does not affect your other agreements or membership access.</p>
  </aside>;
}

export function TermsDocuments() {
  return <div className="terms-documents">{TERMS_DOCUMENTS.map(doc => <details key={doc.id} className={`terms-document ${doc.id === 'arbitration' ? 'arbitration-agreement' : ''}`} open={doc.id === 'arbitration' ? true : undefined}>
    <summary>{doc.title}</summary>
    {doc.id === 'arbitration' && <ArbitrationWarning />}
    <div tabIndex={0} role="region" aria-label={doc.title} className="terms-text">{doc.text}</div>
  </details>)}<LegalContacts /></div>;
}

function ArbitrationWarning() {
  return <div className="arbitration-warning">
    <strong>IMPORTANT: BINDING ARBITRATION &amp; CLASS-ACTION WAIVER</strong>
    <p>This agreement affects how covered disputes are resolved, including court-trial and class-action rights. Read the full agreement, its exceptions, and your 30-day opt-out right before checking the box.</p>
    <p>Arbitration agreement version: {ARBITRATION_VERSION}</p>
  </div>;
}

export function TradingAgreement({ value, onChange }: {
  value: MembershipTermsInput;
  onChange: (value: MembershipTermsInput) => void;
}) {
  return <section className="trading-agreement">
    <h2 className="story">Membership terms &amp; agreements</h2>
    <p>Open and read each document, check all four agreements, and type your full name to sign. Arbitration changes how covered disputes are resolved and includes a 30-day opt-out right.</p>
    {TERMS_DOCUMENTS.map(doc => <div key={doc.id} className={`terms-document ${doc.id === 'arbitration' ? 'arbitration-agreement' : ''}`}>
      {doc.id === 'arbitration' && <ArbitrationWarning />}
      <details open={doc.id === 'arbitration' ? true : undefined}><summary>{doc.title}</summary>
        <div tabIndex={0} role="region" aria-label={doc.title} className="terms-text">{doc.text}</div>
      </details>
      <label className="confirm-check">
        <input type="checkbox" required checked={value.tradingPolicyVersion === TERMS_VERSION && value.acceptedPolicyIds?.includes(doc.id) === true}
          onChange={e => {
            const existing = value.tradingPolicyVersion === TERMS_VERSION ? value.acceptedPolicyIds ?? [] : [];
            const ids = e.target.checked ? [...new Set([...existing, doc.id])] : existing.filter(id => id !== doc.id);
            onChange({ ...value, tradingPolicyAccepted: ids.length === TERMS_DOCUMENTS.length,
              tradingPolicyVersion: TERMS_VERSION, acceptedPolicyIds: ids });
          }} />
        <span>I have read and agree to the {doc.title}{doc.id === 'arbitration' ? '. I understand that covered claims are subject to individual binding arbitration and the class-action waiver, subject to the agreement’s exceptions and my 30-day opt-out right' : ''}.</span>
      </label>
    </div>)}
    <LegalContacts />
    <label>Full name — electronic signature
      <input className="input-night" required minLength={2} maxLength={120} autoComplete="name"
        value={value.tradingPolicySignature ?? ''}
        onChange={e => onChange({ ...value, tradingPolicySignature: e.target.value })} />
    </label>
    <p className="auth-footnote">By checking all four boxes and typing your full name, you electronically sign these agreements. Your signature, the exact terms and contact details, the version, and the acceptance date will be recorded privately with your membership.</p>
  </section>;
}

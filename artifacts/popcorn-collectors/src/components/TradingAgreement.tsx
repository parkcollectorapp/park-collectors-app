import { TERMS_DOCUMENTS, TERMS_VERSION, ARBITRATION_VERSION, CHECKBOX_ACCEPTANCE_EVIDENCE, LEGAL_EMAIL, LEGAL_MAILING_ADDRESS, validMembershipTerms, type MembershipTermsInput } from '@workspace/api-zod/membership-terms';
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
  return <div className="terms-documents">{TERMS_DOCUMENTS.map(doc => <details key={doc.id} id={`terms-${doc.id}`} className={`terms-document ${doc.id === 'arbitration' ? 'arbitration-agreement' : ''}`} open={doc.id === 'arbitration' ? true : undefined}>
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
    <h2 className="story">Terms &amp; conditions</h2>
    <label className="confirm-check">
      <input type="checkbox" required checked={validMembershipTerms(value)}
        onChange={e => onChange({
          ...value,
          tradingPolicyAccepted: e.target.checked,
          tradingPolicyVersion: TERMS_VERSION,
          acceptedPolicyIds: e.target.checked ? TERMS_DOCUMENTS.map(doc => doc.id) : [],
          tradingPolicySignature: e.target.checked ? CHECKBOX_ACCEPTANCE_EVIDENCE : '',
        })} />
      <span>I agree to the <a className="text-link" href={`${import.meta.env.BASE_URL}terms`} target="_blank" rel="noopener noreferrer">Terms &amp; Conditions</a>, including the <a className="text-link" href={`${import.meta.env.BASE_URL}terms#terms-arbitration`} target="_blank" rel="noopener noreferrer"><strong>Binding Arbitration Agreement and Class-Action Waiver</strong></a>.<span className="sr-only"> Links open in a new tab.</span></span>
    </label>
    <p className="auth-footnote">Arbitration affects court-trial and class-action rights, with exceptions and a 30-day opt-out right. Read the full agreements using the links above. Your checkbox acceptance, account ID, acceptance date, and agreement versions are recorded privately.</p>
  </section>;
}

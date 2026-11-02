import { TRADING_POLICY_TEXT, type TradingAgreementInput } from "./trading-policy";
import { LIABILITY_TEXT } from "./policies/liability";
import { IP_TEXT } from "./policies/intellectual-property";
import { ARBITRATION_TEXT, ARBITRATION_VERSION } from "./policies/arbitration";
export { ARBITRATION_VERSION };

// Retain the existing evidence column/contract without claiming a typed signature.
// Older acceptances keep their original member-entered signature unchanged.
export const CHECKBOX_ACCEPTANCE_EVIDENCE = "Affirmative checkbox acceptance (no typed signature)";

// Published versions and their document text are immutable.
export const TERMS_VERSION = "2026-10-28-all-terms-v2";
export const LEGAL_MAILING_ADDRESS = "10263 Industrial Blvd. Covington GA 30014.";
export const LEGAL_EMAIL = "herewegotravel23@gmail.com";
export const TERMS_DOCUMENTS = [
  { id: "trading", title: "Trust, Honesty & Fair Trading Policy", text: TRADING_POLICY_TEXT },
  { id: "liability", title: "Limitation of Liability, Release and Assumption of Risk", text: LIABILITY_TEXT },
  { id: "intellectual-property", title: "Intellectual Property, Disney Disclaimer & Third-Party Rights", text: IP_TEXT },
  { id: "arbitration", title: "Binding Arbitration Agreement and Class Action Waiver", version: ARBITRATION_VERSION, text: ARBITRATION_TEXT },
] as const;
export const TERMS_SNAPSHOT = JSON.stringify({
  version: TERMS_VERSION, documents: TERMS_DOCUMENTS,
  legalMailingAddress: LEGAL_MAILING_ADDRESS, legalEmail: LEGAL_EMAIL,
});
export type MembershipTermsInput = TradingAgreementInput & { acceptedPolicyIds?: Array<typeof TERMS_DOCUMENTS[number]["id"]> };
export function validMembershipTerms(input: MembershipTermsInput) {
  const signature = input.tradingPolicySignature?.trim() ?? "";
  const ids = input.acceptedPolicyIds ?? [];
  return input.tradingPolicyAccepted === true && input.tradingPolicyVersion === TERMS_VERSION &&
    signature.length >= 2 && signature.length <= 120 && /\p{L}/u.test(signature) &&
    ids.length === TERMS_DOCUMENTS.length && new Set(ids).size === ids.length &&
    TERMS_DOCUMENTS.every(doc => ids.includes(doc.id));
}

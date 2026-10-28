// Keep published versions immutable: acceptance records identify this exact text.
export const TRADING_POLICY_VERSION = "2026-10-28";
export type TradingAgreementInput = {
  tradingPolicyAccepted?: boolean;
  tradingPolicyVersion?: string;
  tradingPolicySignature?: string;
};
export function validTradingAgreement(input: TradingAgreementInput) {
  const signature = input.tradingPolicySignature?.trim() ?? "";
  return input.tradingPolicyAccepted === true &&
    input.tradingPolicyVersion === TRADING_POLICY_VERSION &&
    signature.length >= 2 && signature.length <= 120 && /\p{L}/u.test(signature);
}
export const TRADING_POLICY_TEXT = `# Trust, Honesty & Fair Trading Policy

Welcome to our collectors community! Our platform is built on a shared passion for collecting, fair dealing, honesty, and respect. Whether you are buying, selling, or trading collectibles, we expect every member to conduct themselves with integrity and treat others the way they would want to be treated.

By using this platform, you agree to follow the guidelines below.

## 1. Honest Listings & Accurate Descriptions

All buyers and sellers are expected to be truthful and transparent in every transaction.

- Describe items accurately, including their condition, authenticity, defects, damage, missing parts, alterations, and any known issues.
- Use clear, current photographs of the actual item whenever possible.
- Do not misrepresent an item's value, rarity, condition, grade, authenticity, or provenance.
- Disclose whether an item is a reproduction, replica, counterfeit, restored, or otherwise altered.
- Do not use misleading descriptions, deceptive photographs, false claims, or dishonest sales tactics.
- Clearly communicate the total price, shipping costs, payment terms, and any other relevant conditions before completing a transaction.

Honest representation is essential to maintaining a trustworthy collecting community.

## 2. Respectful & Responsible Selling

Sellers are expected to honor their commitments, communicate promptly, ship items within the stated timeframe, package items appropriately, and provide accurate tracking information when available.

Sellers must not accept payment for items they do not intend or are unable to deliver, knowingly sell counterfeit goods as authentic, or cancel completed transactions simply to obtain a higher price elsewhere.

Buyers are expected to read listings carefully, ask questions when necessary, pay as agreed, provide accurate shipping information, and communicate respectfully with sellers.

Both parties are responsible for understanding and agreeing to the terms of their transaction before payment or shipment.

## 3. Payments, Refunds & Cancellations

Buyers and sellers should establish and understand the applicable payment, shipping, return, refund, and cancellation terms before completing a transaction.

Refunds, returns, and cancellations will be handled according to the applicable listing terms, platform policies, payment provider rules, and applicable law.

Neither party should make promises they do not intend to honor. Any agreed changes to a transaction should be documented in the platform's messaging system whenever possible.

## 4. Disputes & Transaction Problems

If a transaction goes wrong, we encourage buyers and sellers to communicate respectfully and make a reasonable effort to resolve the issue directly.

Examples of disputes include:

- An item was never shipped or received.
- An item materially differs from its description.
- An item arrives damaged or is suspected to be counterfeit.
- A buyer or seller fails to honor agreed terms.
- A refund, return, or payment disagreement arises.

Members should keep relevant evidence, including listing details, photographs, messages, shipping records, tracking information, and payment confirmations.

Our platform may review reports and available evidence, request additional information, restrict account activity, or take other appropriate action under our policies. Any assistance we provide is subject to our available capabilities and does not guarantee a particular outcome.

## 5. Chargebacks & Payment Disputes

Buyers should contact the seller and, when appropriate, our support team to attempt to resolve a legitimate transaction problem before escalating it to a payment dispute, when reasonably possible.

Sellers should respond promptly and provide accurate transaction records when responding to a payment dispute.

No member may use false claims, fraudulent chargebacks, fabricated evidence, or intentional payment reversals to obtain merchandise or money improperly.

Nothing in this policy prevents a member from exercising legitimate rights available through their bank, card issuer, payment provider, or applicable law.

## 6. Prohibited Conduct

The following activities are prohibited:

- Fraud, scams, theft, or intentional misrepresentation.
- Selling counterfeit, stolen, or unlawfully obtained items.
- Fake tracking numbers or false delivery claims.
- Manipulating reviews, ratings, or feedback.
- Harassment, threats, intimidation, or abusive communications.
- Circumventing platform safeguards to defraud another member.
- Repeatedly failing to fulfill transactions without reasonable resolution.
- Using the platform for any unlawful transaction.

## 7. Ratings, Feedback & Accountability

Members are encouraged to leave honest, fair, and respectful feedback based on their actual transaction experiences.

Feedback must not contain knowingly false statements, threats, personal information, or retaliatory content intended to manipulate another member.

We may review reports of suspected misconduct and take action consistent with our policies, including removing content, limiting features, suspending accounts, or terminating access when warranted.

## 8. Platform Role & Limitation of Responsibility

Unless expressly stated otherwise in a separate platform policy, our platform provides a marketplace for users to connect and conduct transactions. Buyers and sellers are responsible for evaluating one another, reviewing listings, confirming transaction terms, and complying with applicable laws.

We do not guarantee the authenticity, quality, condition, legality, ownership, delivery, or performance of items offered by users, nor do we guarantee that every user will fulfill their obligations.

To the extent permitted by applicable law, the platform is not responsible for disputes, losses, or damages arising from transactions between users, except to the extent responsibility cannot legally be excluded or is expressly accepted under a separate platform policy.

Nothing in this policy limits any non-waivable consumer rights or other protections provided by law.

## 9. Our Commitment to a Trustworthy Community

We reserve the right, subject to applicable law and our published policies, to investigate reported misconduct and take appropriate action to protect our community.

By using this platform, you acknowledge that honest communication, accurate listings, fair dealing, and responsible conduct are essential to a successful collecting marketplace.

**Buy honestly. Sell fairly. Trade responsibly. Build trust with every transaction.**

Thank you for helping make our collectors community a place where integrity matters.`;

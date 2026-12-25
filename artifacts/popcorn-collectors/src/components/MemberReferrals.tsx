import { useState } from "react";
import { getGetMyReferralsQueryKey, useGetMyReferrals } from "@workspace/api-client-react";
import { ArrowRight, Copy, UsersRound } from "lucide-react";
import "./referrals.css";

export function MemberReferrals() {
  const { data, isLoading, isError, refetch } = useGetMyReferrals({
    query: { queryKey: getGetMyReferralsQueryKey(), retry: false },
  });
  const [copyMessage, setCopyMessage] = useState("");

  const copyShareLink = async () => {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.shareLink);
      setCopyMessage("Share link copied.");
    } catch {
      setCopyMessage("Copy is unavailable here. Select the link and copy it manually.");
    }
  };

  return (
    <section className="referrals-section surface" aria-labelledby="member-referrals-title">
      <div className="form-section-title">
        <UsersRound size={20} aria-hidden="true" />
        <div>
          <h2 id="member-referrals-title" className="story">Referrals</h2>
          <p>Invite another collector to join the community.</p>
        </div>
      </div>
      {isLoading
        ? <p role="status">Loading your referral details…</p>
        : isError || !data
          ? <div className="referral-error" role="alert">
              <p>Your referral details could not be loaded.</p>
              <button className="button-quiet" type="button" onClick={() => void refetch()}>Try again</button>
            </div>
          : <>
              <div className="referral-code-display">
                <span>Your referral code</span>
                <strong>{data.code}</strong>
              </div>
              <label className="referral-link-label">
                Share link
                <span className="referral-link-row">
                  <input className="input-night" value={data.shareLink} readOnly aria-label="Your referral share link" />
                  <button className="button-quiet referral-copy-button" type="button" onClick={() => void copyShareLink()}>
                    <Copy size={15} aria-hidden="true" /> Copy
                  </button>
                </span>
              </label>
              <p className="referral-total">You&apos;ve referred {data.referralCount} {data.referralCount === 1 ? "member" : "members"}</p>
              {copyMessage && <p className="referral-copy-message" role="status">{copyMessage}</p>}
              {data.referralCount > 0 && (
                <ul className="referral-member-list" aria-label="Members you referred">
                  {data.referrals.map((referral, index) => (
                    <li key={`${referral.joinedAt}-${referral.name}-${index}`}>
                      <span>{referral.name}</span>
                      <time dateTime={referral.joinedAt}>{new Date(referral.joinedAt).toLocaleDateString()}</time>
                    </li>
                  ))}
                </ul>
              )}
              <p className="referral-note">Share your link with someone who has not created an account yet.</p>
              <a className="text-link" href={data.shareLink} target="_blank" rel="noreferrer">
                Open share link <ArrowRight size={15} aria-hidden="true" />
              </a>
            </>}
    </section>
  );
}

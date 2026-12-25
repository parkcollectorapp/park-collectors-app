import { getGetAdminReferralsQueryKey, useGetAdminReferrals } from "@workspace/api-client-react";
import { UsersRound } from "lucide-react";
import "./referrals.css";

export function OwnerReferrals() {
  const { data, isLoading, isError, refetch } = useGetAdminReferrals({
    query: { queryKey: getGetAdminReferralsQueryKey(), retry: false },
  });

  return (
    <section className="owner-referrals" aria-label="Member referrals">
      {isLoading
        ? <div className="loading-grid" role="status" aria-label="Loading referrals"><div className="skeleton skeleton-wide" /></div>
        : isError || !data
          ? <div className="empty-panel" role="alert">
              <h2 className="story">Referrals did not load</h2>
              <p>The server could not load member referral data.</p>
              <button className="button-quiet" type="button" onClick={() => void refetch()}>Try again</button>
            </div>
          : !data.length
            ? <div className="empty-panel" data-testid="empty-owner-referrals">
                <UsersRound size={28} aria-hidden="true" />
                <h2 className="story">No referrals yet</h2>
                <p>Members who invite others will appear here.</p>
              </div>
            : <div className="owner-referral-list">
                {data.map(referrer => (
                  <article className="owner-referral-card surface" key={referrer.referrerId}>
                    <header>
                      <div>
                        <h2 className="story">{referrer.referrerName}</h2>
                        <code>{referrer.code}</code>
                      </div>
                      <strong>{referrer.referralCount} {referrer.referralCount === 1 ? "referral" : "referrals"}</strong>
                    </header>
                    <ul className="referral-member-list">
                      {referrer.referrals.map((referral, index) => (
                        <li key={`${referral.joinedAt}-${referral.name}-${index}`}>
                          <span>{referral.name}</span>
                          <time dateTime={referral.joinedAt}>{new Date(referral.joinedAt).toLocaleDateString()}</time>
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>}
    </section>
  );
}

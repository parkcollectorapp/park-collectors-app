import { RefreshCw, Star } from "lucide-react";
import { getGetOwnerAppFeedbackQueryKey, useGetOwnerAppFeedback } from "@workspace/api-client-react";
import type { OwnerAppFeedbackEntry } from "@workspace/api-client-react";
import "./app-feedback.css";

function FeedbackEntry({ entry }: { entry: OwnerAppFeedbackEntry }) {
  return (
    <article className="owner-app-feedback-entry surface" data-testid={`app-feedback-${entry.memberId}`}>
      <header>
        <div>
          <h3 className="story">{entry.memberName}</h3>
          <time dateTime={entry.submittedAt}>{new Date(entry.submittedAt).toLocaleString()}</time>
        </div>
        <span className="owner-app-feedback-rating" aria-label={`${entry.rating} out of 5 stars`}>
          <Star size={15} fill="currentColor" aria-hidden="true" /> {entry.rating}/5
        </span>
      </header>
      <p className="owner-app-feedback-email-status" data-testid="feedback-email-status">
        {entry.emailStatus === "sent"
          ? `Email sent${entry.emailSentAt ? ` · ${new Date(entry.emailSentAt).toLocaleString()}` : ""}`
          : entry.emailStatus === "failed"
            ? "Email could not be sent; the response remains saved here."
            : "Email delivery pending"}
      </p>
      <div className="owner-app-feedback-comments">
        {entry.likes && <section><h4>What they like</h4><p>{entry.likes}</p></section>}
        {entry.dislikes && <section><h4>What they dislike</h4><p>{entry.dislikes}</p></section>}
        {entry.improvements && <section><h4>Improvement ideas</h4><p>{entry.improvements}</p></section>}
      </div>
    </article>
  );
}

export function OwnerAppFeedbackInbox({ ownerId }: { ownerId?: string }) {
  const { data, isLoading, isError, refetch } = useGetOwnerAppFeedback({
    query: {
      queryKey: [...getGetOwnerAppFeedbackQueryKey(), ownerId ?? "owner"],
      enabled: Boolean(ownerId),
      refetchInterval: 60_000,
      refetchIntervalInBackground: false,
      staleTime: 20_000,
    },
  });

  return (
    <section className="owner-app-feedback" aria-labelledby="owner-app-feedback-title">
      <div className="title-block">
        <div>
          <span className="eyebrow">COMMUNITY FEEDBACK</span>
          <h2 id="owner-app-feedback-title" className="story">App feedback</h2>
          <p className="intro-copy">Member ratings and suggestions are visible only in this owner dashboard.</p>
        </div>
      </div>
      {isLoading
        ? <div className="loading-grid" role="status" aria-label="Loading app feedback"><div className="skeleton skeleton-wide" /><div className="skeleton skeleton-wide" /></div>
        : isError
          ? <div className="empty-panel" role="alert"><h3 className="story">Feedback did not load</h3><p>The server could not open member feedback.</p><button className="button-quiet" type="button" onClick={() => void refetch()}><RefreshCw size={15} /> Try again</button></div>
          : !data?.length
            ? <div className="empty-panel" data-testid="empty-app-feedback"><p>No feedback has been submitted yet.</p></div>
            : <div className="owner-app-feedback-list" data-testid="list-app-feedback">{data.map(entry => <FeedbackEntry key={`${entry.memberId}-${entry.submittedAt}`} entry={entry} />)}</div>}
    </section>
  );
}

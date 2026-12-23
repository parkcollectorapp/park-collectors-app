import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetAdminSupportMessagesQueryKey,
  getGetSupportUnreadCountQueryKey,
  useGetAdminSupportMessages,
  useMarkAdminSupportMessageRead,
  useSubmitSupportMessage,
} from "@workspace/api-client-react";
import type { AdminSupportMessage } from "@workspace/api-client-react";
import { Check, LifeBuoy, RefreshCw, Send } from "lucide-react";
import { toast } from "@/hooks/use-toast";
import "./support.css";

function supportError(error: unknown): string {
  const data = (error as { data?: { error?: unknown } } | null)?.data;
  return typeof data?.error === "string" ? data.error : "The message could not be sent. Please try again.";
}

export function SupportPage() {
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const submit = useSubmitSupportMessage();

  const onSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!message.trim()) {
      setError("Enter a message before sending.");
      return;
    }
    submit.mutate(
      { data: { ...(subject.trim() ? { subject: subject.trim() } : {}), message: message.trim() } },
      {
        onSuccess: () => {
          setSubject("");
          setMessage("");
          toast({ title: "Message sent", description: "The support team received your message." });
        },
        onError: issue => setError(supportError(issue)),
      },
    );
  };

  return (
    <section className="support-page" aria-labelledby="support-title">
      <header className="title-block support-title">
        <div>
          <span className="eyebrow"><LifeBuoy size={14} aria-hidden="true" /> MEMBER HELP</span>
          <h1 id="support-title" className="story">Support</h1>
          <p className="intro-copy">Send a message to the app team. We’ll follow up using the email on your collector profile.</p>
        </div>
      </header>
      <form className="support-form surface" onSubmit={onSubmit} data-testid="form-support">
        <label>
          Subject <span className="support-optional">(optional)</span>
          <input
            className="input-night"
            type="text"
            maxLength={160}
            value={subject}
            onChange={event => setSubject(event.target.value)}
            placeholder="What do you need help with?"
            data-testid="input-support-subject"
          />
        </label>
        <label>
          Message
          <textarea
            className="input-night"
            rows={8}
            maxLength={5000}
            required
            value={message}
            onChange={event => setMessage(event.target.value)}
            placeholder="Tell us what happened or how we can help."
            data-testid="input-support-message"
          />
        </label>
        {error && <p className="form-error" role="alert" data-testid="error-support">{error}</p>}
        <button className="button-gold form-submit" type="submit" disabled={submit.isPending} data-testid="button-send-support">
          <Send size={16} aria-hidden="true" /> {submit.isPending ? "Sending…" : "Send message"}
        </button>
      </form>
    </section>
  );
}

function SupportMessageCard({
  message,
  onMarkRead,
  pending,
}: {
  message: AdminSupportMessage;
  onMarkRead: () => void;
  pending: boolean;
}) {
  return (
    <article className={`support-message surface${message.isRead ? "" : " support-message-unread"}`} data-testid={`support-message-${message.id}`}>
      <div className="support-message-header">
        <div>
          <h2 className="story">{message.senderName}</h2>
          <a href={`mailto:${message.senderEmail}`} className="support-sender-email">{message.senderEmail}</a>
        </div>
        <time dateTime={message.createdAt}>{new Date(message.createdAt).toLocaleString()}</time>
      </div>
      <h3 className="support-message-subject">{message.subject || "No subject"}</h3>
      <p className="support-message-body">{message.message}</p>
      {!message.isRead && (
        <button className="button-quiet support-read-button" type="button" disabled={pending} onClick={onMarkRead} data-testid={`button-support-read-${message.id}`}>
          <Check size={15} aria-hidden="true" /> Mark as read
        </button>
      )}
      {message.isRead && <span className="support-read-label">Read</span>}
    </article>
  );
}

export function OwnerSupportInbox() {
  const queryClient = useQueryClient();
  const { data, isLoading, isError, refetch } = useGetAdminSupportMessages({
    query: {
      queryKey: getGetAdminSupportMessagesQueryKey(),
      refetchInterval: 30_000,
      refetchIntervalInBackground: false,
      staleTime: 10_000,
    },
  });
  const markRead = useMarkAdminSupportMessageRead({
    mutation: {
      onSuccess: async () => {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: getGetAdminSupportMessagesQueryKey() }),
          queryClient.invalidateQueries({ queryKey: getGetSupportUnreadCountQueryKey() }),
        ]);
      },
    },
  });

  return (
    <section className="support-inbox" aria-labelledby="support-inbox-title">
      <div className="support-inbox-head">
        <div>
          <span className="eyebrow">MEMBER HELP</span>
          <h2 id="support-inbox-title" className="story">Support inbox</h2>
          <p className="intro-copy">Unread messages are highlighted. Replies open your email app.</p>
        </div>
        <button className="button-quiet" type="button" onClick={() => void refetch()} data-testid="button-refresh-support">
          <RefreshCw size={15} aria-hidden="true" /> Refresh
        </button>
      </div>
      {isLoading
        ? <div className="loading-grid" role="status" aria-label="Loading support messages"><div className="skeleton skeleton-wide" /><div className="skeleton skeleton-wide" /></div>
        : isError
          ? <div className="empty-panel" role="alert"><h3 className="story">Support inbox did not load</h3><p>The server could not load member messages.</p><button className="button-quiet" type="button" onClick={() => void refetch()}>Try again</button></div>
          : !data?.length
            ? <div className="empty-panel" data-testid="empty-support-inbox"><LifeBuoy size={28} /><h3 className="story">No support messages yet</h3><p>Member messages will appear here.</p></div>
            : <div className="support-message-list" data-testid="list-support-messages">
                {data.map(item => (
                  <SupportMessageCard
                    key={item.id}
                    message={item}
                    pending={markRead.isPending}
                    onMarkRead={() => markRead.mutate({ id: item.id })}
                  />
                ))}
              </div>}
    </section>
  );
}

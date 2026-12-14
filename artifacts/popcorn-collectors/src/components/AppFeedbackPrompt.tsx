import { useState, type FormEvent } from "react";
import { useAuth } from "@clerk/react";
import { Star } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetAppFeedbackStatusQueryKey,
  getGetMyProfileQueryKey,
  useDismissAppFeedbackPrompt,
  useGetAppFeedbackStatus,
  useGetMyProfile,
  useSubmitAppFeedback,
} from "@workspace/api-client-react";
import type { AppFeedbackInput, AppFeedbackStatus } from "@workspace/api-client-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import "./app-feedback.css";

const blankFeedback: AppFeedbackInput = { rating: 0, likes: "", dislikes: "", improvements: "" };

function errorText(error: unknown) {
  const message = (error as { data?: { error?: string } } | null)?.data?.error;
  return typeof message === "string" ? message : "Your feedback could not be saved. Please try again.";
}

export function AppFeedbackPrompt() {
  const { isLoaded, isSignedIn } = useAuth();
  const queryClient = useQueryClient();
  const [feedback, setFeedback] = useState<AppFeedbackInput>(blankFeedback);
  const [error, setError] = useState("");
  const [hidden, setHidden] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const { data: profile } = useGetMyProfile({
    query: { queryKey: getGetMyProfileQueryKey(), enabled: Boolean(isLoaded && isSignedIn) },
  });
  const statusKey = getGetAppFeedbackStatusQueryKey();
  const { data: status } = useGetAppFeedbackStatus({
    query: { queryKey: statusKey, enabled: Boolean(isLoaded && isSignedIn && profile?.id), refetchOnWindowFocus: false },
  });
  const submit = useSubmitAppFeedback();
  const dismiss = useDismissAppFeedbackPrompt();
  const open = submitted || (!hidden && Boolean(status?.shouldPrompt));
  const busy = submit.isPending || dismiss.isPending;

  const saveStatus = () => {
    queryClient.setQueryData<AppFeedbackStatus>(statusKey, { shouldPrompt: false });
  };
  const dismissPrompt = () => {
    if (busy) return;
    setError("");
    dismiss.mutate(undefined, {
      onSuccess: () => { saveStatus(); setHidden(true); },
      onError: err => setError(errorText(err)),
    });
  };
  const changeOpen = (nextOpen: boolean) => {
    if (nextOpen) return;
    if (submitted) {
      setHidden(true);
      setSubmitted(false);
      return;
    }
    dismissPrompt();
  };
  const sendFeedback = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!feedback.rating || busy) return;
    setError("");
    submit.mutate({ data: feedback }, {
      onSuccess: () => {
        saveStatus();
        setHidden(true);
        setSubmitted(true);
      },
      onError: err => setError(errorText(err)),
    });
  };

  if (!isLoaded || !isSignedIn || !profile?.id) return null;
  return (
    <Dialog open={open} onOpenChange={changeOpen}>
      <DialogContent className="app-feedback-dialog" data-testid="dialog-app-feedback">
        {submitted ? (
          <div className="app-feedback-thanks">
            <span className="app-feedback-kicker">THANK YOU</span>
            <DialogTitle className="story">Your feedback is in</DialogTitle>
            <DialogDescription>Your comments are saved for the app owner to review.</DialogDescription>
            <button type="button" className="button-gold" onClick={() => setSubmitted(false)}>Done</button>
          </div>
        ) : (
          <>
            <div className="app-feedback-heading">
              <span className="app-feedback-kicker">A QUICK COMMUNITY CHECK-IN</span>
              <DialogTitle className="story">Help us make the app better</DialogTitle>
              <DialogDescription>Rate your experience and tell us what you enjoy, what could be better, and what you would change.</DialogDescription>
            </div>
            <form className="app-feedback-form" onSubmit={sendFeedback}>
              <fieldset className="app-feedback-rating">
                <legend>How would you rate the app?</legend>
                <div className="app-feedback-stars" role="group" aria-label="App rating">
                  {[1, 2, 3, 4, 5].map(value => (
                    <button
                      key={value}
                      type="button"
                      className={feedback.rating >= value ? "app-feedback-star is-selected" : "app-feedback-star"}
                      aria-label={`${value} out of 5 stars`}
                      aria-pressed={feedback.rating === value}
                      onClick={() => setFeedback(current => ({ ...current, rating: value }))}
                    >
                      <Star size={27} fill={feedback.rating >= value ? "currentColor" : "none"} />
                    </button>
                  ))}
                </div>
                <span className="app-feedback-rating-help">{feedback.rating ? `${feedback.rating} out of 5` : "Choose a rating"}</span>
              </fieldset>
              <label>What do you like about the app?
                <textarea maxLength={1500} rows={2} value={feedback.likes} onChange={event => setFeedback(current => ({ ...current, likes: event.target.value }))} />
              </label>
              <label>What do you dislike or find frustrating?
                <textarea maxLength={1500} rows={2} value={feedback.dislikes} onChange={event => setFeedback(current => ({ ...current, dislikes: event.target.value }))} />
              </label>
              <label>What would you improve?
                <textarea maxLength={1500} rows={2} value={feedback.improvements} onChange={event => setFeedback(current => ({ ...current, improvements: event.target.value }))} />
              </label>
              <p className="app-feedback-privacy">Your response is linked to your member account and emailed to the app owner. Please do not include passwords, payment details, or other sensitive information.</p>
              {error && <p className="form-error" role="alert">{error}</p>}
              <div className="app-feedback-actions">
                <button type="button" className="button-quiet" onClick={dismissPrompt} disabled={busy}>Skip this survey</button>
                <button type="submit" className="button-gold" disabled={!feedback.rating || busy}>{submit.isPending ? "Sending…" : "Send feedback"}</button>
              </div>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

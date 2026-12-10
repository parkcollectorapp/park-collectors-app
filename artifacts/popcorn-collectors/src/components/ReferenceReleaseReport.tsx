import { useState } from "react";
import { useSubmitReferenceReleaseReport } from "@workspace/api-client-react";
import "./reference-release-reports.css";

const ISSUE_TYPES = [
  ["release-date", "Release date looks wrong"],
  ["park-location", "Park or location is wrong"],
  ["item-details", "Other release details are wrong"],
  ["photo", "Photo or credit is wrong"],
  ["source", "Source does not support this release"],
  ["other", "Something else"],
] as const;

export function ReferenceReleaseReport({ category, itemId }: { category: string; itemId: string }) {
  const [open, setOpen] = useState(false);
  const [issueType, setIssueType] = useState<(typeof ISSUE_TYPES)[number][0]>("release-date");
  const [details, setDetails] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const report = useSubmitReferenceReleaseReport();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    report.mutate({
      data: { category: category as "sippers" | "pins" | "loungefly" | "ears" | "medallions" | "ice-cream-buckets", itemId, issueType, details: details.trim() },
    }, {
      onSuccess: () => {
        setSent(true);
        setOpen(false);
        setDetails("");
      },
      onError: cause => {
        const data = (cause as { data?: { error?: unknown } })?.data;
        setError(typeof data?.error === "string" ? data.error : "The report could not be sent. Please try again.");
      },
    });
  }

  return <section className="reference-release-report" aria-label="Report catalog information">
    {sent
      ? <p className="reference-release-report-confirmation" role="status">Thanks. Your report was sent privately to the catalog owner.</p>
      : <>
        {!open
          ? <button type="button" className="text-link reference-release-report-trigger" onClick={() => setOpen(true)} data-testid="button-report-reference-release">
              Report a problem with this release
            </button>
          : <form className="reference-release-report-form" onSubmit={submit} data-testid="form-report-reference-release">
              <h2 className="story">Report a release problem</h2>
              <p>This goes to the catalog owner only. The release’s current source details will be saved with your report.</p>
              <label htmlFor={`release-report-type-${itemId}`}>What looks wrong?</label>
              <select id={`release-report-type-${itemId}`} value={issueType} onChange={event => setIssueType(event.target.value as typeof issueType)}>
                {ISSUE_TYPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
              <label htmlFor={`release-report-details-${itemId}`}>What should the owner check? <span>(optional)</span></label>
              <textarea
                id={`release-report-details-${itemId}`}
                value={details}
                onChange={event => setDetails(event.target.value)}
                maxLength={1000}
                rows={3}
                placeholder="Add a date, park, or source detail that could help verify it."
                data-testid="input-report-reference-details"
              />
              {error && <p className="form-error" role="alert">{error}</p>}
              <div className="reference-release-report-actions">
                <button type="submit" className="button-gold" disabled={report.isPending} data-testid="button-submit-reference-report">
                  {report.isPending ? "Sending…" : "Send private report"}
                </button>
                <button type="button" className="button-quiet" disabled={report.isPending} onClick={() => { setOpen(false); setError(""); }}>
                  Cancel
                </button>
              </div>
            </form>}
      </>}
  </section>;
}

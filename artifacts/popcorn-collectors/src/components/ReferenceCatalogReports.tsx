import { useState } from "react";
import { ExternalLink, RotateCw } from "lucide-react";
import { Link } from "wouter";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetAdminReferenceReleaseReportsQueryKey,
  useGetAdminReferenceReleaseReports,
  useReviewReferenceReleaseReport,
  type ReferenceReleaseReport,
} from "@workspace/api-client-react";
import "./reference-release-reports.css";

const ISSUE_LABEL: Record<ReferenceReleaseReport["issueType"], string> = {
  "release-date": "Release date",
  "park-location": "Park or location",
  "item-details": "Release details",
  photo: "Photo or credit",
  source: "Source",
  other: "Other",
};

function safeHref(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}

function formatDate(value: string | null) {
  if (!value) return "Not supplied";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

function ReportCard({ report }: { report: ReferenceReleaseReport }) {
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const review = useReviewReferenceReleaseReport();
  const queryClient = useQueryClient();
  const evidence = report.evidence;
  const sourceHref = safeHref(evidence.sourceUrl);

  function decide(status: "resolved" | "dismissed") {
    setError("");
    review.mutate({ id: report.id, data: { status, reviewNote: note.trim() } }, {
      onSuccess: () => void queryClient.invalidateQueries({ queryKey: getGetAdminReferenceReleaseReportsQueryKey() }),
      onError: cause => {
        const data = (cause as { data?: { error?: unknown } })?.data;
        setError(typeof data?.error === "string" ? data.error : "The review could not be saved. Please try again.");
      },
    });
  }

  return <article className={`release-report-card surface release-report-card-${report.status}`} data-testid={`card-release-report-${report.id}`}>
    <div className="release-report-topline">
      <span className={`release-report-status release-report-status-${report.status}`}>{report.status === "pending" ? "Needs review" : report.status === "resolved" ? "Resolved" : "No change"}</span>
      <time dateTime={report.createdAt}>Reported {formatDate(report.createdAt)}</time>
    </div>
    <h3 className="story">{report.itemName}</h3>
    <p className="release-report-issue"><strong>{ISSUE_LABEL[report.issueType]}:</strong> {report.details || "No additional explanation."}</p>
    <Link className="text-link" href={`/catalog/${report.category}/${encodeURIComponent(report.itemId)}`} data-testid={`link-release-report-item-${report.id}`}>
      Open release page
    </Link>
    <details className="release-report-evidence">
      <summary>Saved source evidence</summary>
      <dl>
        <div><dt>Release date</dt><dd>{evidence.releaseDate ?? (evidence.releaseStatus === "announced" ? "Announced; date not supplied" : "Not supplied")}</dd></div>
        <div><dt>Reported on</dt><dd>{evidence.reportedOn}</dd></div>
        <div><dt>Park or resort</dt><dd>{evidence.location || evidence.resorts.join(", ") || "Not supplied"}</dd></div>
        <div><dt>Catalog notes</dt><dd>{evidence.notes || "None"}</dd></div>
      </dl>
      {sourceHref
        ? <a className="text-link" href={sourceHref} target="_blank" rel="noopener noreferrer" data-testid={`link-release-report-source-${report.id}`}>
            {evidence.sourceTitle || "Original source"} <ExternalLink size={12} aria-hidden="true" />
          </a>
        : <p>{evidence.sourceTitle || "No source title was saved."} · Source link unavailable</p>}
      {evidence.additionalSources.map(source => {
        const href = safeHref(source.url);
        return href ? <a className="text-link" key={source.url} href={href} target="_blank" rel="noopener noreferrer">{source.title} <ExternalLink size={12} aria-hidden="true" /></a> : null;
      })}
      {evidence.imageUrl && <p className="release-report-source-meta">Photo: {evidence.imageCredit || "No credit supplied"} · {evidence.imageUrl}</p>}
    </details>
    {report.status === "pending"
      ? <div className="release-report-review">
          <label htmlFor={`release-report-review-note-${report.id}`}>Owner review note <span>(optional)</span></label>
          <textarea id={`release-report-review-note-${report.id}`} value={note} onChange={event => setNote(event.target.value)} maxLength={500} rows={2} />
          {error && <p className="form-error" role="alert">{error}</p>}
          <div className="reference-release-report-actions">
            <button type="button" className="button-gold" disabled={review.isPending} onClick={() => decide("resolved")} data-testid={`button-resolve-release-report-${report.id}`}>
              {review.isPending ? "Saving…" : "Mark resolved"}
            </button>
            <button type="button" className="button-quiet" disabled={review.isPending} onClick={() => decide("dismissed")} data-testid={`button-dismiss-release-report-${report.id}`}>
              {review.isPending ? "Saving…" : "No catalog change"}
            </button>
          </div>
          <p className="release-report-policy">Reviewing this report changes only its status and note. It does not remove or edit the release or collectors’ saved lists.</p>
        </div>
      : <p className="release-report-review-note">Owner note: {report.reviewNote || "No note added."}</p>}
  </article>;
}

export function ReferenceCatalogReports({ ownerId }: { ownerId?: string }) {
  const { data, isLoading, isError, refetch, isFetching } = useGetAdminReferenceReleaseReports({
    query: { queryKey: [...getGetAdminReferenceReleaseReportsQueryKey(), ownerId], enabled: !!ownerId, refetchInterval: 60_000, refetchIntervalInBackground: false },
  });
  const reports = data ?? [];
  const pending = reports.filter(report => report.status === "pending");
  const reviewed = reports.filter(report => report.status !== "pending");

  return <section className="reference-release-reports" aria-labelledby="reference-release-reports-title">
    <div className="reference-release-reports-heading">
      <div>
        <span className="eyebrow">COLLECTOR REPORTS</span>
        <h2 className="story" id="reference-release-reports-title">Release issues for review</h2>
        <p>Reports are private to the owner and include a saved copy of the release’s source details.</p>
      </div>
      <button className="button-quiet" type="button" disabled={isFetching} onClick={() => void refetch()} aria-label="Refresh release issue reports" data-testid="button-refresh-release-reports">
        <RotateCw size={15} aria-hidden="true" /> Refresh
      </button>
    </div>
    {isLoading ? <p role="status">Loading release reports…</p>
      : isError ? <p role="alert">Release reports could not be loaded. <button type="button" className="text-link" onClick={() => void refetch()}>Try again</button></p>
        : pending.length
          ? <div className="release-report-list">{pending.map(report => <ReportCard key={report.id} report={report} />)}</div>
          : <p className="release-report-empty">No release issues are waiting for review.</p>}
    {!isLoading && !isError && reviewed.length > 0 && <details className="release-report-history">
      <summary>Recently reviewed ({reviewed.length})</summary>
      <div className="release-report-list">{reviewed.map(report => <ReportCard key={report.id} report={report} />)}</div>
    </details>}
  </section>;
}

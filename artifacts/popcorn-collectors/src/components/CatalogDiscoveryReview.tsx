import { useState } from "react";
import { ExternalLink, RotateCw, ShieldCheck } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetAdminCatalogDiscoveriesQueryKey,
  getGetBucketsQueryKey,
  getGetMyReferenceCollectionQueryKey,
  getGetReferenceCatalogAdditionsQueryKey,
  useGetAdminCatalogDiscoveries,
  useReviewCatalogDiscovery,
  type CatalogDiscoverySubmission,
} from "@workspace/api-client-react";
import "./catalog-discovery-review.css";

const LABELS: Record<CatalogDiscoverySubmission["category"], string> = {
  buckets: "Popcorn bucket",
  sippers: "Sipper",
  pins: "Pin",
  loungefly: "Loungefly",
  ears: "Ears or headband",
  medallions: "Medallion",
};

function ReviewCard({ item }: { item: CatalogDiscoverySubmission }) {
  const [name, setName] = useState(item.itemName);
  const [year, setYear] = useState(item.year?.toString() ?? "");
  const [park, setPark] = useState(item.park);
  const [notes, setNotes] = useState("");
  const [reviewNote, setReviewNote] = useState("");
  const [error, setError] = useState("");
  const review = useReviewCatalogDiscovery();
  const qc = useQueryClient();

  const decide = (status: "approved" | "rejected") => {
    setError("");
    const parsedYear = year.trim() ? Number(year) : null;
    if (status === "approved" && (name.trim().length < 2 || park.trim().length < 2 ||
        (item.category === "buckets" && (!parsedYear || !Number.isInteger(parsedYear))))) {
      setError(item.category === "buckets"
        ? "Add the item name, named park, and release year before approval."
        : "Add the item name and named park before approval.");
      return;
    }
    review.mutate({
      id: item.id,
      data: {
        status,
        ...(status === "approved" ? {
          itemName: name.trim(),
          year: parsedYear,
          park: park.trim(),
          notes: notes.trim(),
        } : { reviewNote: reviewNote.trim() }),
      },
    }, {
      onSuccess: () => {
        void qc.invalidateQueries({ queryKey: getGetAdminCatalogDiscoveriesQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetReferenceCatalogAdditionsQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetBucketsQueryKey() });
        void qc.invalidateQueries({ queryKey: getGetMyReferenceCollectionQueryKey() });
      },
      onError: cause => {
        const data = (cause as { data?: { error?: unknown } })?.data;
        setError(typeof data?.error === "string" ? data.error : "Could not save this review. Please try again.");
      },
    });
  };

  return <article className="catalog-discovery-card surface" data-testid={`card-catalog-discovery-${item.id}`}>
    <div className="catalog-discovery-top">
      <span className="eyebrow">{LABELS[item.category]} · OWNER REVIEW</span>
      <time>{new Date(item.createdAt).toLocaleDateString()}</time>
    </div>
    <h3 className="story">{item.itemName}</h3>
    <p className="catalog-discovery-description">{item.visualDescription || "No photo description was supplied."}</p>
    {item.sourceSnippet && <blockquote>{item.sourceSnippet}</blockquote>}
    <a className="catalog-discovery-source" href={item.sourceUrl} target="_blank" rel="noopener noreferrer">
      {item.sourceTitle} <ExternalLink size={13} aria-hidden="true" />
    </a>
    <div className="catalog-discovery-fields">
      <label>Catalog item name<input value={name} maxLength={180} onChange={event => setName(event.target.value)} /></label>
      <label>Park where sold<input value={park} maxLength={140} onChange={event => setPark(event.target.value)} /></label>
      <label>Release year{item.category === "buckets" && <span aria-hidden="true"> *</span>}
        <input type="number" min={1900} max={2100} value={year} onChange={event => setYear(event.target.value)} placeholder="Unknown" />
      </label>
      <label className="catalog-discovery-notes">Owner catalog notes<textarea value={notes} maxLength={1000} rows={2} onChange={event => setNotes(event.target.value)} placeholder="Optional verified details" /></label>
    </div>
    <p className="catalog-discovery-policy"><ShieldCheck size={15} /> Approving publishes a catalog entry and adds it to the submitting collector’s list. Confirm the source supports availability at the named park; do not use retailer-only listings.</p>
    <label className="catalog-discovery-reject-note">Decline note, if declining<textarea value={reviewNote} maxLength={500} rows={2} onChange={event => setReviewNote(event.target.value)} placeholder="Optional explanation" /></label>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="catalog-discovery-actions">
      <button type="button" className="button-gold" disabled={review.isPending} onClick={() => decide("approved")}>
        {review.isPending ? "Saving…" : "Approve and add"}
      </button>
      <button type="button" className="button-quiet" disabled={review.isPending} onClick={() => decide("rejected")}>
        {review.isPending ? "Saving…" : "Decline"}
      </button>
    </div>
  </article>;
}

export function CatalogDiscoveryReview() {
  const { data, isLoading, isError, refetch, isFetching } = useGetAdminCatalogDiscoveries({
    query: { queryKey: getGetAdminCatalogDiscoveriesQueryKey(), refetchInterval: 60_000, refetchIntervalInBackground: false },
  });
  return <section className="catalog-discovery-review" aria-labelledby="catalog-discovery-title">
    <div className="catalog-discovery-heading">
      <div><span className="eyebrow">MEMBER PHOTO SEARCH</span><h2 className="story" id="catalog-discovery-title">Catalog suggestions for review</h2>
        <p>Web-found items stay private until you approve them.</p></div>
      <button className="button-quiet" type="button" disabled={isFetching} onClick={() => void refetch()} aria-label="Refresh catalog suggestions">
        <RotateCw size={15} /> Refresh
      </button>
    </div>
    {isLoading ? <p role="status">Loading catalog suggestions…</p>
      : isError ? <p role="alert">Catalog suggestions could not be loaded. <button type="button" className="text-button" onClick={() => void refetch()}>Try again</button></p>
        : data?.length ? <div className="catalog-discovery-list">{data.map(item => <ReviewCard key={item.id} item={item} />)}</div>
          : <p className="catalog-discovery-empty">No catalog suggestions are waiting for review.</p>}
  </section>;
}

import type { Bucket } from '@workspace/api-client-react';

export function ReleaseHistory({ bucket }: { bucket: Bucket }) {
  return <section className="release-history" aria-labelledby="release-history-title">
    <div className="gold-line" />
    <h2 id="release-history-title" className="story">Release history</h2>
    <p className="intro-copy">One bucket design, with every recorded park release kept together.</p>
    <div className="release-history-list">
      {bucket.releases.map(release => <article className="release-history-card" key={release.id} data-testid={`release-${release.id}`}>
        <h3 className="story">{release.destination}</h3>
        <dl className="release-history-facts">
          <div><dt>Park / area</dt><dd>{release.park}</dd></div>
          <div><dt>Release date</dt><dd>{release.releaseDate || (release.datePrecision === 'Announced (date TBA)' ? 'To be announced' : 'Not recorded')} · {release.year}</dd></div>
          <div><dt>Date precision</dt><dd>{release.datePrecision}</dd></div>
        </dl>
        {release.notes && <p className="detail-notes">{release.notes}</p>}
        {release.verification && <p className="verification">{release.verification}</p>}
      </article>)}
    </div>
  </section>;
}

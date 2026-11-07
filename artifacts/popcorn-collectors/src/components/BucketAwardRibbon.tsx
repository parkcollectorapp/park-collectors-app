import { Award, Sparkles } from 'lucide-react';
import './bucket-award-ribbon.css';

export function BucketAwardRibbon({ story }: { story?: string | null }) {
  const paragraphs = story?.split(/\n{2,}/).map(part => part.trim()) ?? [];
  const headingIndex = paragraphs.indexOf('Award Recommendation');
  if (headingIndex < 0 || !paragraphs[headingIndex + 1]) return null;
  const award = paragraphs[headingIndex + 1];
  const status = paragraphs[headingIndex + 2];
  return <section className="bucket-award-ribbon" aria-label="Award recommendation">
    <div className="bucket-award-medallion" aria-hidden="true"><Award size={36} strokeWidth={1.6} /></div>
    <div className="bucket-award-copy">
      <div className="bucket-award-eyebrow"><Sparkles size={13} aria-hidden="true" /> Collector's Award Recommendation</div>
      <h2>{award}</h2>
      {status && <p>{status}</p>}
    </div>
    <span className="bucket-award-star" aria-hidden="true">✦</span>
  </section>;
}

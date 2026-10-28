import { BookOpen, ExternalLink } from 'lucide-react';

export function CollectorGuideListing() {
  return <section className="surface market-value-panel" aria-labelledby="collector-guide-title" style={{ marginTop: 24 }}>
    <div className="eyebrow"><BookOpen size={16} aria-hidden="true" /> FROM THE APP BUILDER · COLLECTOR GUIDE</div>
    <h2 className="story" id="collector-guide-title">Unofficial 2025 Popcorn Bucket Collectors Guide: Walt Disney World Edition</h2>
    <p>Jeremy Bratcher’s collector guide is available on Amazon.</p>
    <a className="button-gold" href="https://www.amazon.com/dp/B0HFBJVRXC" target="_blank" rel="noopener noreferrer">
      View on Amazon <ExternalLink size={16} aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span>
    </a>
    <p className="muted">External purchase — pricing, payment, shipping, and returns are handled by Amazon, not the app’s Marketplace checkout.</p>
  </section>;
}

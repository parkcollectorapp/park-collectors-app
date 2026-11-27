import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BucketAwardRibbon } from './BucketAwardRibbon';
import stories from '../../../api-server/src/data/behindBucketStories.json';
import { dollywoodChapelStory } from '../../../api-server/src/data/dollywoodChapelStory';

describe('bucket award ribbon', () => {
  it('showcases the supplied train award while retaining its preliminary qualification', () => {
    const html = renderToStaticMarkup(<BucketAwardRibbon story={stories['367']} />);
    expect(html).toContain('<h2>2026 Best Holiday Interactive Popcorn Bucket</h2>');
    expect(html).toContain('<p>Preliminary award recommendation</p>');
    expect(html).toContain('aria-label="Award recommendation"');
  });
  it('does not invent an award for buckets without a recommendation', () => {
    expect(renderToStaticMarkup(<BucketAwardRibbon story={stories['2']} />)).toBe('');
    expect(renderToStaticMarkup(<BucketAwardRibbon />)).toBe('');
  });
  it('shows the chapel recommendation with its preliminary status', () => {
    const html = renderToStaticMarkup(<BucketAwardRibbon story={dollywoodChapelStory} />);
    expect(html).toContain('<h2>2026 Most Meaningful Popcorn Bucket</h2>');
    expect(html).toContain('<p>Preliminary Collector&#x27;s Choice recommendation; not an official award or confirmed win.</p>');
  });
});

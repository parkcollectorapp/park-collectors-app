import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { BucketAwardRibbon } from './BucketAwardRibbon';
import { bdxDroidStory } from '../../../api-server/src/data/bdxDroidStory';
import { monsterHunterAirouStory } from '../../../api-server/src/data/monsterHunterAirouStory';
import stories from '../../../api-server/src/data/behindBucketStories.json';
import { dollywoodChapelStory } from '../../../api-server/src/data/dollywoodChapelStory';
import { nightFlightBioluminatorStory } from '../../../api-server/src/data/nightFlightBioluminatorStory';

describe('bucket award ribbon', () => {
  it('shows the BDX Droid suggestion as preliminary without the disclaimer', () => {
    const html = renderToStaticMarkup(<BucketAwardRibbon story={bdxDroidStory} />);
    expect(html).toContain('<h2>2026 Best Transforming Popcorn Bucket</h2>');
    expect(html).toContain('<p>Preliminary Collector&#x27;s Choice recommendation.</p>');
    expect(html).not.toContain('not an official award or confirmed win');
  });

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
  it('shows the NightFlight award recommendation as preliminary', () => {
    const html = renderToStaticMarkup(<BucketAwardRibbon story={nightFlightBioluminatorStory} />);
    expect(html).toContain('<h2>2026 Best Attraction-Inspired Dollywood Popcorn Bucket</h2>');
    expect(html).toContain('<p>Preliminary Collector&#x27;s Choice award recommendation; not a confirmed win.</p>');
  });
  it('shows the Monster Hunter Airou Collector’s Choice recommendation', () => {
    const html = renderToStaticMarkup(<BucketAwardRibbon story={monsterHunterAirouStory} />);
    expect(html).toContain('<h2>2023 Best Interactive Video Game-Inspired Popcorn Bucket</h2>');
    expect(html).toContain('<p>Collector&#x27;s Choice Award Recommendation</p>');
  });
});

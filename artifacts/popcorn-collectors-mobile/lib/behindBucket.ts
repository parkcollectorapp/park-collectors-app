/**
 * Behind the Bucket story parsing — a faithful port of the website's
 * renderer (artifacts/popcorn-collectors/src/components/BehindBucket.tsx,
 * BucketAwardRibbon.tsx, and lib/catalogBrowseCharacters.ts) so the app
 * splits the owner's story blob into the exact same sections under the
 * exact same rules:
 *  - paragraphs split on blank lines;
 *  - the first paragraph is the intro (a trailing colon is stripped);
 *  - a paragraph that exactly matches a named heading starts a named
 *    section; anything before the first named heading becomes a
 *    "Label: text" section split on its first colon, or an untitled one.
 */

export interface StorySection {
  heading: string;
  paragraphs: string[];
}

const NAMED_HEADINGS = new Set([
  'Why This Bucket Matters',
  'Did You Know?',
  'Why Collectors Love It',
  'Preservation Tips',
  'Display Tips',
  'Award Recommendation',
  "Collector's Snapshot",
  'One-Liner',
  'The Story',
  "Collector Spotlight — Figment's Christmas Makeover",
  'Collector Spotlight — Protecting the Popcorn',
  'Collector Spotlight — A Droid That Transforms',
  'Another Fun Fact',
  "Collector's Memory",
  'Design Highlights',
  'Buying Checklist',
  "Collector's Note",
  "Collector's Takeaway",
  "Collector's Score",
  'Quick Facts',
  'Original Selling Locations',
  'Estimated Market Value',
  "Collector's Checklist",
  "Editor's Assessment",
  "Collector's Verdict",
  'Publication Note',
  'Source Note',
]);

export interface ParsedStory {
  intro: string;
  sections: StorySection[];
}

export function parseBehindBucketStory(story?: string | null): ParsedStory {
  const paragraphs = story?.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean) ?? [];
  const intro = paragraphs[0]?.replace(/:$/, '') ?? '';
  const sections: StorySection[] = [];
  let namedSection = false;
  for (const paragraph of paragraphs.slice(1)) {
    if (NAMED_HEADINGS.has(paragraph)) {
      sections.push({ heading: paragraph, paragraphs: [] });
      namedSection = true;
      continue;
    }
    if (namedSection) {
      sections[sections.length - 1].paragraphs.push(paragraph);
      continue;
    }
    const separator = paragraph.indexOf(':');
    sections.push(
      separator > 0
        ? { heading: paragraph.slice(0, separator), paragraphs: [paragraph.slice(separator + 1).trim()] }
        : { heading: '', paragraphs: [paragraph] },
    );
  }
  return { intro, sections };
}

export const SIDEBAR_HEADINGS = new Set(['Preservation Tips', 'Display Tips', 'Award Recommendation']);

const TOY_STORY_ORDER = [
  'Why This Bucket Matters',
  'Did You Know?',
  'Why Collectors Love It',
  'Preservation Tips',
  'Display Tips',
  'Award Recommendation',
];

/** The sections after the optional Toy Story grouping and hidden-heading removal. */
export function displayedStorySections(
  sections: StorySection[],
  toyStoryLayout: boolean,
  hiddenSectionHeadings: string[],
): StorySection[] {
  if (!toyStoryLayout) {
    return sections.filter((section) => !hiddenSectionHeadings.includes(section.heading));
  }
  const grouped = new Map<string, string[]>(TOY_STORY_ORDER.map((heading) => [heading, []]));
  const headingFor = (heading: string): string => {
    if (SIDEBAR_HEADINGS.has(heading)) return heading;
    if (
      heading === 'Why This Bucket Matters' ||
      heading === 'Why Collectors Love It' ||
      heading === "Collector's Note" ||
      heading === "Collector's Takeaway" ||
      heading === "Editor's Assessment" ||
      heading === "Collector's Verdict" ||
      heading.startsWith('Collector Spotlight —')
    ) {
      return 'Why Collectors Love It';
    }
    if (heading === 'One-Liner' || heading === 'The Story') return 'Why This Bucket Matters';
    return 'Did You Know?';
  };
  for (const section of sections) {
    if (hiddenSectionHeadings.includes(section.heading)) continue;
    grouped.get(headingFor(section.heading))?.push(...section.paragraphs);
  }
  return TOY_STORY_ORDER.map((heading) => ({ heading, paragraphs: grouped.get(heading)! }));
}

export interface PlacementResult {
  sections: StorySection[];
  /** Intro paragraph to render ahead of the sections (story placement only). */
  intro: string | null;
}

/**
 * Applies the website's placement filter. For the story placement, a
 * dedicated "The Story" section is hoisted first with the intro folded
 * into it; otherwise the intro renders on its own ahead of the sections.
 */
export function placementStorySections(
  displayed: StorySection[],
  placement: 'story' | 'sidebar',
  intro: string,
): PlacementResult {
  let visible = displayed.filter((section) =>
    placement === 'sidebar' ? SIDEBAR_HEADINGS.has(section.heading) : !SIDEBAR_HEADINGS.has(section.heading),
  );
  const storyIndex = placement === 'sidebar' ? -1 : visible.findIndex((section) => section.heading === 'The Story');
  if (storyIndex >= 0) {
    const storySection = visible[storyIndex];
    visible = [
      {
        ...storySection,
        paragraphs: intro ? [intro, ...storySection.paragraphs] : storySection.paragraphs,
      },
      ...visible.filter((_, index) => index !== storyIndex),
    ];
    return { sections: visible, intro: null };
  }
  return { sections: visible, intro: placement !== 'sidebar' && intro ? intro : null };
}

/** Paragraphs of the "Design Highlights" section, wherever it sits in the story. */
export function designHighlightParagraphs(sections: StorySection[]): string[] {
  const section = sections.find((s) => s.heading.toLowerCase() === 'design highlights');
  return section?.paragraphs ?? [];
}

export interface BuyingChecklistData {
  intro?: string;
  items: string[];
}

/** Extracts the interactive checklist from the story's "Buying Checklist" section. */
export function buyingChecklistData(sections: StorySection[]): BuyingChecklistData | null {
  const section = sections.find((s) => s.heading.toLowerCase() === 'buying checklist');
  if (!section) return null;
  const lines = section.paragraphs.flatMap((paragraph) =>
    paragraph.split('\n').map((line) => line.trim()).filter(Boolean),
  );
  const checklistItems = lines
    .filter((line) => /^[-*]\s+/.test(line))
    .map((line) => line.replace(/^[-*]\s+/, ''));
  const introLines = lines.filter((line) => !/^[-*]\s+/.test(line));
  const items = checklistItems.length ? checklistItems : lines;
  if (!items.length) return null;
  return { intro: checklistItems.length ? introLines.join(' ') || undefined : undefined, items };
}

/** The award ribbon reads the raw story, independent of section placement. */
export function storyAward(story?: string | null): { award: string; status?: string } | null {
  const paragraphs = story?.split(/\n{2,}/).map((part) => part.trim()) ?? [];
  const headingIndex = paragraphs.indexOf('Award Recommendation');
  if (headingIndex < 0 || !paragraphs[headingIndex + 1]) return null;
  return { award: paragraphs[headingIndex + 1], status: paragraphs[headingIndex + 2] };
}

/** Per-bucket guide layout rules, copied from the website's BucketDetail. */
export function guideLayoutForBucket(bucket: { id: string; name: string }): {
  toyStoryLayout: boolean;
  hiddenSectionHeadings: string[];
} {
  const toyStoryLayout = ['Baymax & Mochi', 'BDX Droid', 'Toy Story Gingerbread House'].includes(bucket.name);
  const hiddenSectionHeadings = [
    ...new Set([
      ...(bucket.name === 'Baymax & Mochi'
        ? [
            "Collector's Snapshot",
            'Design Highlights',
            'Buying Checklist',
            "Collector's Score",
            'Quick Facts',
            'Original Selling Locations',
            'Estimated Market Value',
            "Collector's Checklist",
            'Source Note',
          ]
        : bucket.name === 'BDX Droid'
          ? [
              "Collector's Snapshot",
              'Design Highlights',
              'Buying Checklist',
              "Collector's Score",
              'Quick Facts',
              'Original Selling Locations',
            ]
          : bucket.id === 'universal-japan-monster-hunter-airou'
            ? ['Award Recommendation']
            : []),
      'Design Highlights',
      'Buying Checklist',
    ]),
  ];
  return { toyStoryLayout, hiddenSectionHeadings };
}

const mickey = /\bmickey\b/i;
const minnie = /\bminnie(?:\s+mouse)?\b/i;

/** Display-only character tag aliases, as on the website. */
export function catalogDisplayCharacterTags(tags: string[] = []): string[] {
  return [
    ...new Set(
      tags.map((tag) => (mickey.test(tag) ? 'Mickey Mouse' : minnie.test(tag) ? 'Minnie Mouse' : tag.trim())).filter(Boolean),
    ),
  ];
}

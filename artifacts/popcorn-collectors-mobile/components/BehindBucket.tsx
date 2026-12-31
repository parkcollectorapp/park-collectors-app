import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useColors } from '@/hooks/useColors';
import {
  designHighlightParagraphs,
  displayedStorySections,
  parseBehindBucketStory,
  placementStorySections,
  storyAward,
  type StorySection,
} from '@/lib/behindBucket';

type Colors = ReturnType<typeof useColors>;

/** One story paragraph: a "- "-led block renders as a bullet list, as on the website. */
function StoryParagraph({ body, colors }: { body: string; colors: Colors }) {
  if (body.startsWith('- ')) {
    return (
      <View style={styles.bulletList}>
        {body.split('\n').map((line, index) => (
          <View key={index} style={styles.bulletRow}>
            <Text style={[styles.bullet, { color: colors.primary }]}>•</Text>
            <Text style={[styles.paragraph, styles.bulletText, { color: colors.foreground }]}>
              {line.replace(/^- /, '')}
            </Text>
          </View>
        ))}
      </View>
    );
  }
  return <Text style={[styles.paragraph, { color: colors.foreground }]}>{body}</Text>;
}

function PanelHeader({ eyebrow, title, colors }: { eyebrow: string; title: string; colors: Colors }) {
  return (
    <View style={styles.header}>
      <Ionicons name="sparkles" size={20} color={colors.primary} />
      <View style={styles.headerCopy}>
        <Text style={[styles.eyebrow, { color: colors.primary }]}>{eyebrow}</Text>
        <Text style={[styles.title, { color: colors.foreground }]}>{title}</Text>
      </View>
    </View>
  );
}

export interface BehindBucketProps {
  story?: string | null;
  placement: 'story' | 'sidebar' | 'highlights';
  toyStoryLayout?: boolean;
  hiddenSectionHeadings?: string[];
  fallbackHighlights?: string[];
}

/**
 * The website's Behind the Bucket panels: the main story, the
 * "Care, display & awards" sidebar sections, and the Design Highlights
 * panel — same sections, same order, same words.
 */
export function BehindBucket({
  story,
  placement,
  toyStoryLayout = false,
  hiddenSectionHeadings = [],
  fallbackHighlights = [],
}: BehindBucketProps) {
  const colors = useColors();
  const { intro, sections } = parseBehindBucketStory(story);

  if (placement === 'highlights') {
    const highlights = designHighlightParagraphs(sections);
    const fallback = fallbackHighlights.filter(Boolean);
    return (
      <View style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <PanelHeader eyebrow="COLLECTOR GUIDE" title="Design Highlights" colors={colors} />
        {highlights.length ? (
          highlights.map((body, index) => <StoryParagraph key={index} body={body} colors={colors} />)
        ) : (
          <>
            <Text style={[styles.paragraph, { color: colors.foreground }]}>
              {fallback.length
                ? 'Dedicated design notes are not available for this bucket yet. These catalog details are shown instead:'
                : 'Dedicated design notes are not available for this bucket yet.'}
            </Text>
            {fallback.map((detail, index) => (
              <Text key={index} style={[styles.paragraph, { color: colors.foreground }]}>
                {detail}
              </Text>
            ))}
          </>
        )}
      </View>
    );
  }

  const displayed = displayedStorySections(sections, toyStoryLayout, hiddenSectionHeadings);
  const { sections: visible, intro: introText } = placementStorySections(displayed, placement, intro);
  if (placement === 'sidebar' && !visible.length) return null;

  const title = placement === 'sidebar' ? 'Care, display & awards' : 'Behind the Bucket';
  const eyebrow = placement === 'sidebar' ? 'COLLECTOR GUIDE' : 'COLLECTOR STORY';
  return (
    <View style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <PanelHeader eyebrow={eyebrow} title={title} colors={colors} />
      {story ? (
        <>
          {introText ? (
            <Text style={[styles.paragraph, styles.intro, { color: colors.foreground }]}>{introText}</Text>
          ) : null}
          {visible.map((section: StorySection, index: number) => (
            <View key={index} style={styles.section}>
              {section.heading ? (
                <Text style={[styles.sectionHeading, { color: colors.foreground }]}>{section.heading}</Text>
              ) : null}
              {section.paragraphs.map((body, paragraphIndex) => (
                <StoryParagraph key={paragraphIndex} body={body} colors={colors} />
              ))}
            </View>
          ))}
        </>
      ) : (
        <Text style={[styles.paragraph, { color: colors.mutedForeground }]}>
          A story for this bucket is coming soon.
        </Text>
      )}
    </View>
  );
}

/** The gold award ribbon shown when the story carries an Award Recommendation. */
export function BucketAwardRibbon({ story }: { story?: string | null }) {
  const colors = useColors();
  const result = storyAward(story);
  if (!result) return null;
  return (
    <View style={[styles.ribbon, { backgroundColor: colors.card, borderColor: colors.primary }]}>
      <Ionicons name="ribbon" size={34} color={colors.primary} />
      <View style={styles.ribbonCopy}>
        <View style={styles.ribbonEyebrowRow}>
          <Ionicons name="sparkles" size={12} color={colors.primary} />
          <Text style={[styles.ribbonEyebrow, { color: colors.primary }]}>
            {"Collector's Award Recommendation"}
          </Text>
        </View>
        <Text style={[styles.ribbonAward, { color: colors.foreground }]}>{result.award}</Text>
        {result.status ? (
          <Text style={[styles.paragraph, { color: colors.mutedForeground }]}>{result.status}</Text>
        ) : null}
      </View>
      <Text style={[styles.ribbonStar, { color: colors.primary }]}>✦</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 16, gap: 12, borderWidth: 1, borderRadius: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerCopy: { gap: 2 },
  eyebrow: { fontSize: 9, letterSpacing: 1.25, fontWeight: '800' },
  title: { fontFamily: 'Georgia', fontSize: 19, lineHeight: 25 },
  section: { gap: 8 },
  sectionHeading: { fontFamily: 'Georgia', fontSize: 17, lineHeight: 23, marginTop: 4 },
  paragraph: { fontSize: 14, lineHeight: 21 },
  intro: { fontSize: 15, lineHeight: 23 },
  bulletList: { gap: 8 },
  bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  bullet: { fontSize: 15, lineHeight: 22, fontWeight: '700' },
  bulletText: { flex: 1 },
  ribbon: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderWidth: 1,
    borderRadius: 16,
  },
  ribbonCopy: { flex: 1, gap: 3 },
  ribbonEyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  ribbonEyebrow: { fontSize: 9, letterSpacing: 1.1, fontWeight: '800', textTransform: 'uppercase' },
  ribbonAward: { fontFamily: 'Georgia', fontSize: 18, lineHeight: 24 },
  ribbonStar: { fontSize: 16 },
});

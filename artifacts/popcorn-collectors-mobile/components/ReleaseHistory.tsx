import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Bucket } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';

/** The website's Release history: every recorded park release of the design. */
export function ReleaseHistory({ bucket }: { bucket: Bucket }) {
  const colors = useColors();
  return (
    <View style={styles.section}>
      <View style={[styles.goldLine, { backgroundColor: colors.primary }]} />
      <Text style={[styles.title, { color: colors.foreground }]}>Release history</Text>
      <Text style={[styles.intro, { color: colors.mutedForeground }]}>
        One bucket design, with every recorded park release kept together.
      </Text>
      <View style={styles.list}>
        {bucket.releases.map((release) => (
          <View
            key={release.id}
            style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <Text style={[styles.cardTitle, { color: colors.foreground }]}>{release.destination}</Text>
            <View style={styles.facts}>
              <View style={styles.fact}>
                <Text style={[styles.factLabel, { color: colors.mutedForeground }]}>Park / area</Text>
                <Text style={[styles.factValue, { color: colors.foreground }]}>{release.park}</Text>
              </View>
              <View style={styles.fact}>
                <Text style={[styles.factLabel, { color: colors.mutedForeground }]}>Release date</Text>
                <Text style={[styles.factValue, { color: colors.foreground }]}>
                  {release.releaseDate ||
                    (release.datePrecision === 'Announced (date TBA)' ? 'To be announced' : 'Not recorded')}{' '}
                  · {release.year}
                </Text>
              </View>
              <View style={styles.fact}>
                <Text style={[styles.factLabel, { color: colors.mutedForeground }]}>Date precision</Text>
                <Text style={[styles.factValue, { color: colors.foreground }]}>{release.datePrecision}</Text>
              </View>
            </View>
            {release.notes ? (
              <Text style={[styles.notes, { color: colors.foreground }]}>{release.notes}</Text>
            ) : null}
            {release.verification ? (
              <Text style={[styles.verification, { color: colors.mutedForeground }]}>
                {release.verification}
              </Text>
            ) : null}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  goldLine: { height: 2, borderRadius: 1, opacity: 0.7 },
  title: { fontFamily: 'Georgia', fontSize: 21, lineHeight: 27 },
  intro: { fontSize: 13, lineHeight: 19 },
  list: { gap: 12 },
  card: { padding: 15, gap: 10, borderWidth: 1, borderRadius: 16 },
  cardTitle: { fontFamily: 'Georgia', fontSize: 17, lineHeight: 23 },
  facts: { gap: 7 },
  fact: { flexDirection: 'row', gap: 10 },
  factLabel: { fontSize: 12, fontWeight: '700', width: 104 },
  factValue: { fontSize: 13, flex: 1 },
  notes: { fontSize: 13, lineHeight: 20 },
  verification: { fontSize: 12, lineHeight: 18 },
});

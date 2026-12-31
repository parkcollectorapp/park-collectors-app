import React from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { Bucket } from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { formatMoneyValue, parseConditionGuide } from '@/lib/marketValueGuide';

/**
 * The website's Current value panel: the verified range, the owner's
 * condition-by-condition price chart when the method carries one, the
 * value source, and the eBay completed-sales search.
 */
export function MarketValuePanel({ bucket }: { bucket: Bucket }) {
  const colors = useColors();
  const marketValue = bucket.marketValue;
  const guide = marketValue ? parseConditionGuide(marketValue.method) : null;
  const sourceSuffix = marketValue?.asOf ? ` · recorded ${marketValue.asOf}` : '';
  const ebayUrl = `https://www.ebay.com/sch/i.html?_nkw=${encodeURIComponent(
    `${bucket.name} Disney popcorn bucket`,
  )}&LH_Complete=1&LH_Sold=1`;

  return (
    <View style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.eyebrow, { color: colors.primary }]}>COLLECTOR MARKET</Text>
      <Text style={[styles.title, { color: colors.foreground }]}>Current value</Text>
      {marketValue ? (
        <>
          <Text style={[styles.range, { color: colors.primary }]}>
            {formatMoneyValue(marketValue.low, marketValue.currency)}–
            {formatMoneyValue(marketValue.high, marketValue.currency)}
          </Text>
          {guide ? (
            <>
              <View style={styles.chart}>
                {guide.rows.map((row, index) => (
                  <View
                    key={row.condition}
                    style={[
                      styles.chartRow,
                      index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.chartCondition, { color: colors.foreground }]}>{row.condition}</Text>
                    <Text style={[styles.chartPrice, { color: colors.foreground }]}>{row.price}</Text>
                  </View>
                ))}
              </View>
              {guide.footnote ? (
                <Text style={[styles.source, { color: colors.mutedForeground }]}>{guide.footnote}</Text>
              ) : null}
              <Text style={[styles.source, { color: colors.mutedForeground }]}>
                {marketValue.sourceName}
                {sourceSuffix}
              </Text>
            </>
          ) : (
            <Text style={[styles.source, { color: colors.mutedForeground }]}>
              {marketValue.method} · {marketValue.sourceName}
              {sourceSuffix}
            </Text>
          )}
          {marketValue.sourceUrl ? (
            <Pressable
              accessibilityRole="link"
              onPress={() => void Linking.openURL(marketValue.sourceUrl)}
              style={styles.linkRow}
            >
              <Text style={[styles.link, { color: colors.primary }]}>View source</Text>
              <Ionicons name="arrow-forward" size={14} color={colors.primary} />
            </Pressable>
          ) : null}
        </>
      ) : (
        <>
          <Text style={[styles.range, { color: colors.foreground }]}>No reliable estimate found yet</Text>
          <Text style={[styles.source, { color: colors.mutedForeground }]}>
            We only show a range when a source has usable evidence for this exact design. Condition and
            completeness can change resale prices.
          </Text>
        </>
      )}
      <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(ebayUrl)} style={styles.linkRow}>
        <Text style={[styles.link, { color: colors.primary }]}>Search completed sales</Text>
        <Ionicons name="arrow-forward" size={14} color={colors.primary} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 16, gap: 10, borderWidth: 1, borderRadius: 16 },
  eyebrow: { fontSize: 9, letterSpacing: 1.25, fontWeight: '800' },
  title: { fontFamily: 'Georgia', fontSize: 19, lineHeight: 25 },
  range: { fontFamily: 'Georgia', fontSize: 22, lineHeight: 29 },
  chart: { borderRadius: 10, overflow: 'hidden' },
  chartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    gap: 12,
  },
  chartCondition: { fontSize: 13, fontWeight: '700', flexShrink: 1 },
  chartPrice: { fontSize: 13 },
  source: { fontSize: 12, lineHeight: 18 },
  linkRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  link: { fontSize: 13, fontWeight: '700' },
});

import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useColors } from '@/hooks/useColors';
import { buyingChecklistData, parseBehindBucketStory } from '@/lib/behindBucket';

const STORAGE_PREFIX = 'park-collectors:buying-checklist:';

/**
 * The website's interactive Buying Checklist (BucketBuyingChecklist):
 * tick items off, watch "N of M checked", persisted per bucket on the
 * device under the same storage key the website uses in localStorage.
 */
export function BuyingChecklist({
  bucketId,
  intro,
  items,
}: {
  bucketId: string;
  intro?: string;
  items: string[];
}) {
  const colors = useColors();
  const storageKey = `${STORAGE_PREFIX}${bucketId}`;
  const [checkedItems, setCheckedItems] = useState<Set<string>>(new Set());
  const itemKeys = items.map((item, index) => `${index}:${item}`);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(storageKey)
      .then((raw) => {
        if (cancelled || !raw) return;
        try {
          const saved = JSON.parse(raw);
          if (Array.isArray(saved)) {
            setCheckedItems(new Set(saved.filter((item): item is string => typeof item === 'string')));
          }
        } catch {
          // Keep the checklist usable for this visit if storage is unreadable.
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [storageKey]);

  useEffect(() => {
    AsyncStorage.setItem(storageKey, JSON.stringify([...checkedItems])).catch(() => undefined);
  }, [checkedItems, storageKey]);

  const toggleItem = (key: string) => {
    setCheckedItems((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const checkedCount = items.filter((_, index) => checkedItems.has(itemKeys[index])).length;

  return (
    <View style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.header}>
        <Ionicons name="list" size={20} color={colors.primary} />
        <View style={styles.headerCopy}>
          <Text style={[styles.eyebrow, { color: colors.primary }]}>COLLECTOR GUIDE</Text>
          <Text style={[styles.title, { color: colors.foreground }]}>Buying Checklist</Text>
        </View>
      </View>
      {intro ? <Text style={[styles.paragraph, { color: colors.foreground }]}>{intro}</Text> : null}
      <View style={styles.items}>
        {items.map((item, index) => {
          const key = itemKeys[index];
          const checked = checkedItems.has(key);
          return (
            <Pressable
              key={key}
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
              onPress={() => toggleItem(key)}
              style={styles.itemRow}
            >
              <View
                style={[
                  styles.box,
                  {
                    borderColor: checked ? colors.primary : colors.mutedForeground,
                    backgroundColor: checked ? colors.primary : 'transparent',
                  },
                ]}
              >
                {checked ? <Ionicons name="checkmark" size={14} color={colors.primaryForeground} /> : null}
              </View>
              <Text style={[styles.paragraph, styles.itemText, { color: colors.foreground }]}>{item}</Text>
            </Pressable>
          );
        })}
      </View>
      <Text style={[styles.progress, { color: colors.mutedForeground }]}>
        {checkedCount} of {items.length} checked
      </Text>
    </View>
  );
}

/** Renders the story's Buying Checklist panel, or nothing when the story has none. */
export function BehindBucketChecklist({ story, bucketId }: { story?: string | null; bucketId: string }) {
  const { sections } = parseBehindBucketStory(story);
  const data = buyingChecklistData(sections);
  if (!data) return null;
  return <BuyingChecklist bucketId={bucketId} intro={data.intro} items={data.items} />;
}

const styles = StyleSheet.create({
  panel: { padding: 16, gap: 12, borderWidth: 1, borderRadius: 16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  headerCopy: { gap: 2 },
  eyebrow: { fontSize: 9, letterSpacing: 1.25, fontWeight: '800' },
  title: { fontFamily: 'Georgia', fontSize: 19, lineHeight: 25 },
  paragraph: { fontSize: 14, lineHeight: 21 },
  items: { gap: 10 },
  itemRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  box: {
    width: 22,
    height: 22,
    borderWidth: 1.5,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  itemText: { flex: 1 },
  progress: { fontSize: 12, lineHeight: 17 },
});

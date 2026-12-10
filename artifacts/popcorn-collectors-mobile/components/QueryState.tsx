import React from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useColors } from '@/hooks/useColors';

export function LoadingState({ label = 'Loading the collection…' }: { label?: string }) {
  const colors = useColors();
  return (
    <View style={styles.state}>
      <ActivityIndicator color={colors.primary} />
      <Text style={[styles.stateText, { color: colors.mutedForeground }]}>{label}</Text>
    </View>
  );
}

export function ErrorState({ onRetry }: { onRetry: () => void }) {
  const colors = useColors();
  return (
    <View style={[styles.notice, { borderColor: colors.border, backgroundColor: colors.card }]}>
      <Text style={[styles.noticeTitle, { color: colors.foreground }]}>Couldn’t load this page</Text>
      <Text style={[styles.stateText, { color: colors.mutedForeground }]}>
        Check your connection and try again.
      </Text>
      <Pressable
        accessibilityRole="button"
        testID="retry-load"
        onPress={onRetry}
        style={({ pressed }) => [
          styles.retry,
          { backgroundColor: colors.primary, opacity: pressed ? 0.78 : 1 },
        ]}
      >
        <Text style={{ color: colors.primaryForeground, fontWeight: '700' }}>Try again</Text>
      </Pressable>
    </View>
  );
}

export function EmptyState({ title, detail }: { title: string; detail: string }) {
  const colors = useColors();
  return (
    <View style={[styles.notice, { borderColor: colors.border, backgroundColor: colors.card }]}>
      <Text style={[styles.noticeTitle, { color: colors.foreground }]}>{title}</Text>
      <Text style={[styles.stateText, { color: colors.mutedForeground }]}>{detail}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  state: { minHeight: 150, alignItems: 'center', justifyContent: 'center', gap: 12 },
  stateText: { fontSize: 13, lineHeight: 19, textAlign: 'center' },
  notice: { borderWidth: 1, borderRadius: 18, padding: 18, alignItems: 'center', gap: 10 },
  noticeTitle: { fontSize: 16, fontWeight: '700', textAlign: 'center' },
  retry: { minHeight: 42, paddingHorizontal: 18, borderRadius: 13, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
});

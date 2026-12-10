import React, { type ReactNode } from 'react';
import { Platform, ScrollView, StyleSheet, View, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';

const starPositions = [
  { top: '5%', left: '12%', size: 2 },
  { top: '9%', left: '81%', size: 2 },
  { top: '22%', left: '91%', size: 1 },
  { top: '34%', left: '7%', size: 1 },
  { top: '46%', left: '73%', size: 2 },
  { top: '59%', left: '19%', size: 1 },
  { top: '71%', left: '87%', size: 1 },
  { top: '84%', left: '42%', size: 2 },
  { top: '93%', left: '8%', size: 1 },
];

export function AppPage({
  children,
  contentStyle,
  keyboardAware = false,
}: {
  children: ReactNode;
  contentStyle?: ViewStyle;
  keyboardAware?: boolean;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const top = Platform.OS === 'web' ? 67 : insets.top + 8;
  const bottom = Platform.OS === 'web' ? 34 : 24;

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        {starPositions.map((star, index) => (
          <View
            key={index}
            style={[
              styles.star,
              {
                top: star.top as `${number}%`,
                left: star.left as `${number}%`,
                width: star.size,
                height: star.size,
                backgroundColor: index % 2 === 0 ? colors.primary : '#aaa2e8',
                opacity: index % 3 === 0 ? 0.45 : 0.72,
              },
            ]}
          />
        ))}
      </View>
      {keyboardAware ? (
        <KeyboardAwareScrollViewCompat
          contentContainerStyle={[
            styles.content,
            { paddingTop: top, paddingBottom: bottom },
            contentStyle,
          ]}
          bottomOffset={24}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </KeyboardAwareScrollViewCompat>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.content,
            { paddingTop: top, paddingBottom: bottom },
            contentStyle,
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden' },
  content: { flexGrow: 1, paddingHorizontal: 20, gap: 18 },
  star: { position: 'absolute', borderRadius: 99 },
});

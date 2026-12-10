import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useColors } from '@/hooks/useColors';
import { openWebsite } from '@/lib/website';
import {
  LEGAL_EMAIL,
  LEGAL_MAILING_ADDRESS,
  TERMS_DOCUMENTS,
  TERMS_VERSION,
} from '@workspace/api-zod/membership-terms';

export function MembershipAgreementReview({
  checked,
  onChange,
  testIDPrefix,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  testIDPrefix: string;
}) {
  const colors = useColors();
  const [expandedDocuments, setExpandedDocuments] = useState<string[]>(['arbitration']);

  const toggleDocument = (id: string) => {
    setExpandedDocuments((current) => current.includes(id)
      ? current.filter((value) => value !== id)
      : [...current, id]);
  };

  return (
    <View style={[styles.section, { borderTopColor: colors.border }]}>
      <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Review your member agreements</Text>
      <Text style={[styles.body, { color: colors.mutedForeground }]}>
        Read each agreement before accepting. Current agreement version: {TERMS_VERSION}.
      </Text>
      <View style={[styles.arbitrationNotice, { borderColor: colors.border, backgroundColor: colors.secondary }]}>
        <Text style={[styles.documentTitle, { color: colors.foreground }]}>Important: binding arbitration and class-action waiver</Text>
        <Text style={[styles.help, { color: colors.mutedForeground }]}>
          This agreement affects court-trial and class-action rights. Review its exceptions and 30-day opt-out right before agreeing.
        </Text>
      </View>
      {TERMS_DOCUMENTS.map((document) => {
        const expanded = expandedDocuments.includes(document.id);
        return (
          <View key={document.id} style={[styles.document, { borderColor: colors.border, backgroundColor: colors.input }]}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded }}
              testID={`${testIDPrefix}-terms-${document.id}`}
              onPress={() => toggleDocument(document.id)}
              style={styles.documentToggle}
            >
              <Text style={[styles.documentTitle, { color: colors.foreground }]}>{document.title}</Text>
              <Text style={[styles.link, { color: colors.primary }]}>{expanded ? 'Hide' : 'Read'}</Text>
            </Pressable>
            {expanded ? <Text selectable style={[styles.documentText, { color: colors.mutedForeground }]}>{document.text}</Text> : null}
          </View>
        );
      })}
      <Text style={[styles.help, { color: colors.mutedForeground }]}>
        Legal notices: {LEGAL_MAILING_ADDRESS} · {LEGAL_EMAIL}
      </Text>
      <Pressable accessibilityRole="button" onPress={() => void openWebsite('/terms')}>
        <Text style={[styles.link, { color: colors.primary }]}>Open the full terms page</Text>
      </Pressable>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        testID={`${testIDPrefix}-terms-consent`}
        onPress={() => onChange(!checked)}
        style={styles.checkRow}
      >
        <View style={[styles.checkbox, { borderColor: checked ? colors.primary : colors.mutedForeground, backgroundColor: checked ? colors.primary : 'transparent' }]}>
          {checked ? <Text style={[styles.checkmark, { color: colors.primaryForeground }]}>✓</Text> : null}
        </View>
        <Text style={[styles.body, styles.checkCopy, { color: colors.foreground }]}>
          I have read and agree to all four agreements, including the Binding Arbitration Agreement and Class-Action Waiver.
        </Text>
      </Pressable>
      <Text style={[styles.help, { color: colors.mutedForeground }]}>
        Your account ID, checkbox acceptance, date, and agreement versions are recorded privately.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { borderTopWidth: 1, paddingTop: 14, gap: 10, marginTop: 3 },
  sectionTitle: { fontFamily: 'Georgia', fontSize: 18, lineHeight: 24 },
  body: { fontSize: 13, lineHeight: 19 },
  help: { fontSize: 11, lineHeight: 17 },
  arbitrationNotice: { borderWidth: 1, borderRadius: 13, padding: 12, gap: 4 },
  document: { borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  documentToggle: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, paddingHorizontal: 12 },
  documentTitle: { flex: 1, fontSize: 12, fontWeight: '700', lineHeight: 18 },
  documentText: { fontSize: 11, lineHeight: 17, paddingHorizontal: 12, paddingBottom: 12 },
  link: { fontSize: 12, fontWeight: '700', paddingVertical: 4 },
  checkRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 6 },
  checkbox: { width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  checkmark: { fontSize: 15, fontWeight: '900', lineHeight: 18 },
  checkCopy: { flex: 1 },
});

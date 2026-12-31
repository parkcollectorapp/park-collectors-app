import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetMyShelfQueryKey,
  useUpdateBucketState,
  type Bucket,
  type Shelf,
} from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';

function fieldsFor(bucket: Bucket) {
  return {
    price: bucket.purchasePrice == null ? '' : String(bucket.purchasePrice),
    location: bucket.purchaseLocation ?? '',
    memory: bucket.memory ?? '',
  };
}

/**
 * The website's private purchase-details form (PurchaseDetailsForm):
 * price paid, where acquired, and a memory — saved through the same
 * PATCH /collectors/buckets/:id/state fields, visible only to the owner.
 */
export function PurchaseDetailsForm({ bucket }: { bucket: Bucket }) {
  const colors = useColors();
  const [fields, setFields] = useState(() => fieldsFor(bucket));
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const dirty = useRef(false);
  const update = useUpdateBucketState();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!dirty.current) setFields(fieldsFor(bucket));
  }, [bucket.purchasePrice, bucket.purchaseLocation, bucket.memory]);

  const change = (field: keyof typeof fields, value: string) => {
    dirty.current = true;
    setSaved(false);
    setError('');
    setFields((current) => ({ ...current, [field]: value }));
  };

  const save = () => {
    const purchasePrice = fields.price.trim() ? Number(fields.price) : null;
    if (
      purchasePrice !== null &&
      (!Number.isFinite(purchasePrice) || purchasePrice < 0 || purchasePrice > 99999999.99)
    ) {
      setError('Enter an amount between $0 and $99,999,999.99, or leave it blank.');
      return;
    }
    const data = {
      purchasePrice,
      purchaseLocation: fields.location.trim() || null,
      memory: fields.memory.trim() || null,
    };
    setError('');
    setSaved(false);
    update.mutate(
      { id: bucket.id, data },
      {
        onSuccess: () => {
          dirty.current = false;
          queryClient.setQueryData<Shelf>(getGetMyShelfQueryKey(), (current) =>
            current
              ? {
                  ...current,
                  owned: current.owned.map((item) => (item.id === bucket.id ? { ...item, ...data } : item)),
                }
              : current,
          );
          void queryClient.invalidateQueries({ queryKey: getGetMyShelfQueryKey() });
          setSaved(true);
        },
        onError: () => setError('Your purchase details could not be saved. Please try again.'),
      },
    );
  };

  const inputStyle = [styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.input }];
  const placeholderColor = colors.mutedForeground;

  return (
    <View style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.eyebrow, { color: colors.primary }]}>MY COLLECTION · PRIVATE TO YOU</Text>
      <Text style={[styles.title, { color: colors.foreground }]}>My purchase details</Text>
      <View style={styles.privateNote}>
        <Ionicons name="lock-closed" size={15} color={colors.mutedForeground} />
        <Text style={[styles.noteText, { color: colors.mutedForeground }]}>
          Only you can see what you paid, where you acquired this bucket, and your memory—even when you
          share your collection.
        </Text>
      </View>
      <View style={styles.form}>
        <View style={styles.field}>
          <Text style={[styles.fieldLabel, { color: colors.foreground }]}>How much did you pay? (USD)</Text>
          <TextInput
            accessibilityLabel="How much did you pay? (USD)"
            style={inputStyle}
            keyboardType="decimal-pad"
            value={fields.price}
            onChangeText={(value) => change('price', value)}
            placeholder="e.g. 35.00"
            placeholderTextColor={placeholderColor}
            editable={!update.isPending}
          />
        </View>
        <View style={styles.field}>
          <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Where did you acquire it?</Text>
          <TextInput
            accessibilityLabel="Where did you acquire it?"
            style={inputStyle}
            maxLength={200}
            value={fields.location}
            onChangeText={(value) => change('location', value)}
            placeholder="Park, store, online seller, trade, or gift"
            placeholderTextColor={placeholderColor}
            editable={!update.isPending}
          />
        </View>
        <View style={styles.field}>
          <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Your memory</Text>
          <TextInput
            accessibilityLabel="Your memory"
            style={[inputStyle, styles.textarea]}
            multiline
            maxLength={2000}
            value={fields.memory}
            onChangeText={(value) => change('memory', value)}
            placeholder="The story behind adding this bucket to your collection"
            placeholderTextColor={placeholderColor}
            editable={!update.isPending}
          />
        </View>
        {error ? (
          <Text style={[styles.error, { color: colors.destructive }]}>{error}</Text>
        ) : null}
        {saved ? (
          <Text style={[styles.success, { color: colors.primary }]}>
            Your private purchase details have been saved.
          </Text>
        ) : null}
        <Pressable
          accessibilityRole="button"
          disabled={update.isPending}
          onPress={save}
          style={({ pressed }) => [
            styles.submit,
            { backgroundColor: colors.primary, opacity: pressed || update.isPending ? 0.78 : 1 },
          ]}
        >
          <Text style={[styles.submitText, { color: colors.primaryForeground }]}>
            {update.isPending ? 'Saving…' : 'Save my purchase details'}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 16, gap: 10, borderWidth: 1, borderRadius: 16 },
  eyebrow: { fontSize: 9, letterSpacing: 1.25, fontWeight: '800' },
  title: { fontFamily: 'Georgia', fontSize: 19, lineHeight: 25 },
  privateNote: { flexDirection: 'row', gap: 7, alignItems: 'flex-start' },
  noteText: { flex: 1, fontSize: 12, lineHeight: 18 },
  form: { gap: 12 },
  field: { gap: 6 },
  fieldLabel: { fontSize: 13, fontWeight: '700' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 13, paddingHorizontal: 13, fontSize: 14 },
  textarea: { minHeight: 96, paddingTop: 12, textAlignVertical: 'top' },
  error: { fontSize: 13, lineHeight: 19 },
  success: { fontSize: 13, lineHeight: 19, fontWeight: '700' },
  submit: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  submitText: { fontSize: 14, fontWeight: '800' },
});

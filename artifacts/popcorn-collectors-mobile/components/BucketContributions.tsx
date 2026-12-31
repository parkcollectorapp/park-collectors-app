import React, { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import {
  getGetBucketContributionsQueryKey,
  getGetContributionReviewQueueQueryKey,
  getGetMyContributionsQueryKey,
  useGetBucketContributions,
  useGetMyContributions,
  useRequestContributionUpload,
  useSubmitBucketContribution,
  type Bucket,
  type ContributionUploadInputContentType,
} from '@workspace/api-client-react';
import { useColors } from '@/hooks/useColors';
import { useBucketImageSource } from '@/hooks/useBucketImage';

const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_SIZE = 8 * 1024 * 1024;
const STATUS_LABEL = { pending: 'Awaiting review', approved: 'Approved', rejected: 'Not approved' } as const;

interface PickedPhoto {
  uri: string;
  name: string;
  mimeType: string;
  size: number;
}

function ContributionPhoto({ url, height }: { url: string; height: number }) {
  const colors = useColors();
  const source = useBucketImageSource(url);
  const [failed, setFailed] = useState(false);
  if (!source || failed) {
    return (
      <View style={[styles.photoFallback, { height, backgroundColor: colors.muted }]}>
        <Ionicons name="image-outline" size={26} color={colors.primary} />
      </View>
    );
  }
  return (
    <Image
      source={source}
      style={[styles.photo, { height }]}
      resizeMode="cover"
      onError={() => setFailed(true)}
    />
  );
}

/**
 * The website's BucketContributions: approved collector notes & photos,
 * the share-what-you-know form (information + optional photo + the
 * Collector's Memory fieldset) sent for owner review, and the member's
 * own submissions with their review status.
 */
export function BucketContributions({ bucket }: { bucket: Bucket }) {
  const colors = useColors();
  const queryClient = useQueryClient();
  const pub = useGetBucketContributions(bucket.id, {
    query: { queryKey: getGetBucketContributionsQueryKey(bucket.id), refetchInterval: 30_000 },
  });
  const mine = useGetMyContributions({
    query: { queryKey: getGetMyContributionsQueryKey(), refetchInterval: 30_000 },
  });
  const submit = useSubmitBucketContribution();
  const requestUpload = useRequestContributionUpload();
  const [releaseId, setReleaseId] = useState(bucket.releases[0]?.id ?? '');
  const [text, setText] = useState('');
  const [memory, setMemory] = useState({ dateAcquired: '', purchasedAt: '', pricePaid: '', companions: '', favoriteMemory: '' });
  const [file, setFile] = useState<PickedPhoto | null>(null);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [busy, setBusy] = useState(false);

  const releaseName = (id: string) => {
    const release = bucket.releases.find((x) => x.id === id);
    return release ? `${release.destination} · ${release.park}` : '';
  };
  const myHere = (mine.data || []).filter((c) => c.bucketId === bucket.id);
  const approved = pub.data || [];
  const favoriteMemoryLabel =
    bucket.id === '367'
      ? "Favorite Mickey's Very Merry Christmas Party Memory"
      : bucket.id === '368'
        ? 'Favorite Walt Disney World Christmas or Toy Story Memory'
        : bucket.id === '369'
          ? 'Favorite EPCOT Holiday Memory'
          : 'Favorite Memory';

  const pick = async () => {
    setError('');
    setDone('');
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (result.canceled || !result.assets?.length) return;
    const asset = result.assets[0];
    const mimeType =
      asset.mimeType ??
      (/\.png$/i.test(asset.uri)
        ? 'image/png'
        : /\.webp$/i.test(asset.uri)
          ? 'image/webp'
          : /\.jpe?g$/i.test(asset.uri)
            ? 'image/jpeg'
            : '');
    if (!ALLOWED_TYPES.includes(mimeType)) {
      setError('Photos must be JPEG, PNG, or WebP.');
      setFile(null);
      return;
    }
    const size = asset.fileSize ?? 0;
    if (size > MAX_SIZE) {
      setError('Photos must be 8 MB or smaller.');
      setFile(null);
      return;
    }
    setFile({
      uri: asset.uri,
      name: asset.fileName ?? 'Photo',
      mimeType,
      size,
    });
  };

  const onSubmit = async () => {
    setError('');
    setDone('');
    const memoryLines = [
      memory.dateAcquired && `Date Acquired: ${memory.dateAcquired}`,
      memory.purchasedAt.trim() && `Purchased At: ${memory.purchasedAt.trim()}`,
      memory.pricePaid.trim() && `Price Paid: ${memory.pricePaid.trim()}`,
      memory.companions.trim() && `Who Was With You: ${memory.companions.trim()}`,
      memory.favoriteMemory.trim() && `${favoriteMemoryLabel}: ${memory.favoriteMemory.trim()}`,
    ].filter(Boolean) as string[];
    const information = [memoryLines.length ? `Collector's Memory\n${memoryLines.join('\n')}` : '', text.trim()]
      .filter(Boolean)
      .join('\n\n');
    if (!information && !file) {
      setError('Add some information, a photo, or both.');
      return;
    }
    if (information.length > 4000) {
      setError(
        'Please keep your memory and additional information within 4,000 characters combined. Your entries have not been changed.',
      );
      return;
    }
    setBusy(true);
    try {
      let photoUploadId: string | undefined;
      if (file) {
        const up = await requestUpload.mutateAsync({
          data: {
            contentType: file.mimeType as ContributionUploadInputContentType,
            size: file.size,
            purpose: 'contribution',
          },
        });
        const blob = await (await fetch(file.uri)).blob();
        const res = await fetch(up.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': file.mimeType },
          body: blob,
        });
        if (!res.ok) throw new Error('The photo upload did not finish. Your details are still here, so please try again.');
        photoUploadId = up.uploadId;
      }
      // A regional history-only entry is not a standalone database bucket.
      const historyOnlyRelease = releaseId.startsWith(`${bucket.id}-`);
      const submissionInformation = historyOnlyRelease
        ? [`Park release: ${releaseName(releaseId)}`, information].filter(Boolean).join('\n\n')
        : information;
      if (submissionInformation.length > 4000)
        throw new Error('The photo or information exceeds the submission limit. Please shorten your information and try again.');
      await submit.mutateAsync({
        id: historyOnlyRelease ? bucket.id : releaseId || bucket.id,
        data: {
          ...(submissionInformation ? { information: submissionInformation } : {}),
          ...(photoUploadId ? { photoUploadId } : {}),
        },
      });
      setText('');
      setFile(null);
      setMemory({ dateAcquired: '', purchasedAt: '', pricePaid: '', companions: '', favoriteMemory: '' });
      setDone('Thank you. Your submission is waiting for the owner to review it.');
      void queryClient.invalidateQueries({ queryKey: getGetMyContributionsQueryKey() });
      void queryClient.invalidateQueries({ queryKey: getGetBucketContributionsQueryKey(bucket.id) });
      void queryClient.invalidateQueries({ queryKey: getGetContributionReviewQueueQueryKey() });
    } catch (err) {
      setError(
        err instanceof Error && err.message.startsWith('The photo')
          ? err.message
          : 'We could not send your submission. Your details are still here, so please try again.',
      );
    } finally {
      setBusy(false);
    }
  };

  const inputStyle = [styles.input, { color: colors.foreground, borderColor: colors.border, backgroundColor: colors.input }];
  const placeholderColor = colors.mutedForeground;

  return (
    <View style={[styles.panel, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <View style={styles.eyebrowRow}>
        <Ionicons name="sparkles" size={14} color={colors.primary} />
        <Text style={[styles.eyebrow, { color: colors.primary }]}>FROM FELLOW COLLECTORS</Text>
      </View>
      <Text style={[styles.title, { color: colors.foreground }]}>Collector notes and photos</Text>
      <Text style={[styles.intro, { color: colors.mutedForeground }]}>
        Approved information and photos shared by members. Catalog details above are unchanged.
      </Text>

      {pub.isLoading ? (
        <Text style={[styles.body, { color: colors.mutedForeground }]}>Loading collector notes…</Text>
      ) : pub.isError ? (
        <View style={styles.alertRow}>
          <Text style={[styles.body, styles.flexText, { color: colors.foreground }]}>
            Collector notes could not load.
          </Text>
          <Pressable accessibilityRole="button" onPress={() => void pub.refetch()} style={[styles.smallButton, { borderColor: colors.border }]}>
            <Text style={[styles.smallButtonText, { color: colors.foreground }]}>Try again</Text>
          </Pressable>
        </View>
      ) : approved.length ? (
        <View style={styles.list}>
          {approved.map((c) => (
            <View key={c.id} style={[styles.contribCard, { borderColor: colors.border }]}>
              {c.photoUrl ? <ContributionPhoto url={c.photoUrl} height={180} /> : null}
              <View style={styles.contribBody}>
                {bucket.releases.length > 1 && releaseName(c.releaseId) ? (
                  <Text style={[styles.chip, { color: colors.primary }]}>{releaseName(c.releaseId)}</Text>
                ) : null}
                {c.information ? (
                  <Text style={[styles.body, { color: colors.foreground }]}>{c.information}</Text>
                ) : null}
                <Text style={[styles.small, { color: colors.mutedForeground }]}>
                  {new Date(c.createdAt).toLocaleDateString()}
                </Text>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Text style={[styles.body, { color: colors.mutedForeground }]}>
          No approved collector notes yet. Be the first to share what you know.
        </Text>
      )}

      <View style={[styles.divider, { backgroundColor: colors.primary }]} />

      <Text style={[styles.subTitle, { color: colors.foreground }]}>Share what you know</Text>
      <View style={[styles.notice, { borderColor: colors.border }]}>
        <Ionicons name="shield-checkmark" size={16} color={colors.primary} />
        <Text style={[styles.small, styles.flexText, { color: colors.mutedForeground }]}>
          Your information and photos become public only after the owner approves them. Your name and
          contact details are never published. Submit only photos you took or have permission to share.
        </Text>
      </View>

      <View style={styles.form}>
        {bucket.releases.length > 1 ? (
          <View style={styles.field}>
            <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Park release</Text>
            <View style={styles.chipRow}>
              {bucket.releases.map((release) => {
                const selected = releaseId === release.id;
                return (
                  <Pressable
                    key={release.id}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                    disabled={busy}
                    onPress={() => setReleaseId(release.id)}
                    style={[
                      styles.selectChip,
                      {
                        borderColor: selected ? colors.primary : colors.border,
                        backgroundColor: selected ? colors.secondary : colors.input,
                      },
                    ]}
                  >
                    <Text style={[styles.small, { color: colors.foreground }]}>
                      {release.destination} · {release.park} ({release.year})
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <View style={[styles.fieldset, { borderColor: colors.border }]}>
          <Text style={[styles.legend, { color: colors.foreground }]}>{"Collector's Memory"}</Text>
          <Text style={[styles.small, { color: colors.mutedForeground }]}>
            Optional. Include only details you are comfortable sharing with other members after owner
            approval. Your private collection purchase details are separate.
          </Text>
          <View style={styles.field}>
            <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Date Acquired</Text>
            <TextInput
              accessibilityLabel="Date Acquired"
              style={inputStyle}
              value={memory.dateAcquired}
              onChangeText={(value) => setMemory({ ...memory, dateAcquired: value })}
              placeholder="YYYY-MM-DD"
              placeholderTextColor={placeholderColor}
              editable={!busy}
            />
          </View>
          <View style={styles.field}>
            <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Purchased At</Text>
            <TextInput
              accessibilityLabel="Purchased At"
              style={inputStyle}
              maxLength={200}
              value={memory.purchasedAt}
              onChangeText={(value) => setMemory({ ...memory, purchasedAt: value })}
              placeholderTextColor={placeholderColor}
              editable={!busy}
            />
          </View>
          <View style={styles.field}>
            <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Price Paid</Text>
            <TextInput
              accessibilityLabel="Price Paid"
              style={inputStyle}
              maxLength={100}
              value={memory.pricePaid}
              onChangeText={(value) => setMemory({ ...memory, pricePaid: value })}
              placeholder="e.g. $35.00"
              placeholderTextColor={placeholderColor}
              editable={!busy}
            />
          </View>
          <View style={styles.field}>
            <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Who Was With You</Text>
            <TextInput
              accessibilityLabel="Who Was With You"
              style={inputStyle}
              maxLength={200}
              value={memory.companions}
              onChangeText={(value) => setMemory({ ...memory, companions: value })}
              placeholderTextColor={placeholderColor}
              editable={!busy}
            />
          </View>
          <View style={styles.field}>
            <Text style={[styles.fieldLabel, { color: colors.foreground }]}>{favoriteMemoryLabel}</Text>
            <TextInput
              accessibilityLabel={favoriteMemoryLabel}
              style={[inputStyle, styles.textarea]}
              multiline
              maxLength={2000}
              value={memory.favoriteMemory}
              onChangeText={(value) => setMemory({ ...memory, favoriteMemory: value })}
              placeholderTextColor={placeholderColor}
              editable={!busy}
            />
          </View>
        </View>

        <View style={styles.field}>
          <Text style={[styles.fieldLabel, { color: colors.foreground }]}>Information</Text>
          <TextInput
            accessibilityLabel="Information"
            testID="input-contrib-information"
            style={[inputStyle, styles.textarea]}
            multiline
            maxLength={4000}
            value={text}
            onChangeText={setText}
            placeholder="Release details, where you found it, variations you noticed"
            placeholderTextColor={placeholderColor}
            editable={!busy}
          />
        </View>

        <View style={styles.field}>
          <Text style={[styles.fieldLabel, { color: colors.foreground }]}>
            Photo (optional, JPEG, PNG, or WebP up to 8 MB)
          </Text>
          <Pressable
            accessibilityRole="button"
            testID="input-contrib-photo"
            disabled={busy}
            onPress={() => void pick()}
            style={[styles.pickButton, { borderColor: colors.border, backgroundColor: colors.input }]}
          >
            <Ionicons name="camera" size={16} color={colors.foreground} />
            <Text style={[styles.small, { color: colors.foreground }]}>
              {file ? file.name : 'Choose a photo'}
            </Text>
          </Pressable>
          {file ? (
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => setFile(null)}>
              <Text style={[styles.small, { color: colors.destructive }]}>Remove photo</Text>
            </Pressable>
          ) : null}
        </View>

        {error ? <Text style={[styles.body, { color: colors.destructive }]}>{error}</Text> : null}
        {done ? <Text style={[styles.body, styles.success, { color: colors.primary }]}>{done}</Text> : null}
        <Pressable
          accessibilityRole="button"
          testID="button-contrib-submit"
          disabled={busy}
          onPress={() => void onSubmit()}
          style={({ pressed }) => [
            styles.submit,
            { backgroundColor: colors.primary, opacity: pressed || busy ? 0.78 : 1 },
          ]}
        >
          <Text style={[styles.submitText, { color: colors.primaryForeground }]}>
            {busy ? 'Sending…' : 'Send for review'}
          </Text>
        </Pressable>
      </View>

      <Text style={[styles.subTitle, { color: colors.foreground }]}>Your submissions</Text>
      {mine.isLoading ? (
        <Text style={[styles.body, { color: colors.mutedForeground }]}>Loading your submissions…</Text>
      ) : mine.isError ? (
        <View style={styles.alertRow}>
          <Text style={[styles.body, styles.flexText, { color: colors.foreground }]}>
            Your submissions could not load.
          </Text>
          <Pressable accessibilityRole="button" onPress={() => void mine.refetch()} style={[styles.smallButton, { borderColor: colors.border }]}>
            <Text style={[styles.smallButtonText, { color: colors.foreground }]}>Try again</Text>
          </Pressable>
        </View>
      ) : myHere.length ? (
        <View style={styles.list}>
          {myHere.map((c) => (
            <View key={c.id} style={[styles.mineRow, { borderColor: colors.border }]}>
              {c.photoUrl ? (
                <View style={styles.minePhoto}>
                  <ContributionPhoto url={c.photoUrl} height={64} />
                </View>
              ) : null}
              <View style={styles.flexText}>
                <Text style={[styles.chip, { color: colors.primary }]}>{STATUS_LABEL[c.status]}</Text>
                {bucket.releases.length > 1 ? (
                  <Text style={[styles.small, { color: colors.mutedForeground }]}>
                    {c.destination} · {c.park}
                  </Text>
                ) : null}
                {c.information ? (
                  <Text style={[styles.body, { color: colors.foreground }]}>{c.information}</Text>
                ) : null}
                {c.reviewNote ? (
                  <Text style={[styles.small, { color: colors.mutedForeground }]}>
                    Owner note: {c.reviewNote}
                  </Text>
                ) : null}
                <Text style={[styles.small, { color: colors.mutedForeground }]}>
                  Sent {new Date(c.createdAt).toLocaleDateString()}
                </Text>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Text style={[styles.body, { color: colors.mutedForeground }]}>
          You have not sent anything for this bucket yet.
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { padding: 16, gap: 12, borderWidth: 1, borderRadius: 16 },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  eyebrow: { fontSize: 9, letterSpacing: 1.25, fontWeight: '800' },
  title: { fontFamily: 'Georgia', fontSize: 21, lineHeight: 27 },
  subTitle: { fontFamily: 'Georgia', fontSize: 17, lineHeight: 23, marginTop: 4 },
  intro: { fontSize: 13, lineHeight: 19 },
  body: { fontSize: 13, lineHeight: 20 },
  small: { fontSize: 12, lineHeight: 18 },
  flexText: { flex: 1 },
  list: { gap: 12 },
  contribCard: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  contribBody: { padding: 12, gap: 6 },
  chip: { fontSize: 11, fontWeight: '800', letterSpacing: 0.4 },
  photo: { width: '100%' },
  photoFallback: { width: '100%', alignItems: 'center', justifyContent: 'center' },
  divider: { height: 2, borderRadius: 1, opacity: 0.7 },
  alertRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  smallButton: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  smallButtonText: { fontSize: 12, fontWeight: '700' },
  notice: { flexDirection: 'row', gap: 8, borderWidth: 1, borderRadius: 12, padding: 12, alignItems: 'flex-start' },
  form: { gap: 12 },
  field: { gap: 6 },
  fieldLabel: { fontSize: 13, fontWeight: '700' },
  input: { minHeight: 48, borderWidth: 1, borderRadius: 13, paddingHorizontal: 13, fontSize: 14 },
  textarea: { minHeight: 96, paddingTop: 12, textAlignVertical: 'top' },
  fieldset: { borderWidth: 1, borderRadius: 12, padding: 14, gap: 12 },
  legend: { fontFamily: 'Georgia', fontSize: 16, lineHeight: 22 },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  selectChip: { borderWidth: 1, borderRadius: 11, paddingHorizontal: 10, paddingVertical: 8 },
  pickButton: {
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
  },
  success: { fontWeight: '700' },
  submit: { minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  submitText: { fontSize: 14, fontWeight: '800' },
  mineRow: { flexDirection: 'row', gap: 10, borderWidth: 1, borderRadius: 14, padding: 12 },
  minePhoto: { width: 64, borderRadius: 10, overflow: 'hidden' },
});

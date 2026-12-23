#!/usr/bin/env node
import { createReadStream } from 'node:fs';
import { Storage } from '@google-cloud/storage';
const DEST_BUCKET_NAME = process.env.DEST_BUCKET || 'park-collectors-app-photos';
const DRY_RUN = process.argv.includes('--dry-run');
const CONCURRENCY = 8;
function bucketNameFromPath(p, label) {
  const parts = String(p || '').split('/').filter(Boolean);
  if (parts.length === 0) throw new Error(`${label} is not set`);
  return parts[0];
}
const srcBucketName = bucketNameFromPath(process.env.PRIVATE_OBJECT_DIR, 'PRIVATE_OBJECT_DIR');
const pubFirst = String(process.env.PUBLIC_OBJECT_SEARCH_PATHS || '').split(',')[0];
const pubBucketName = bucketNameFromPath(pubFirst, 'PUBLIC_OBJECT_SEARCH_PATHS');
if (srcBucketName !== pubBucketName) throw new Error(`Source bucket mismatch: ${srcBucketName} vs ${pubBucketName}`);
if (srcBucketName === DEST_BUCKET_NAME) throw new Error('Source and destination are the same bucket');
if (!process.env.DEST_KEY_FILE) throw new Error('DEST_KEY_FILE is not set');
const sourceClient = new Storage({
  credentials: {
    audience: 'replit',
    subject_token_type: 'access_token',
    token_url: 'http://127.0.0.1:1106/token',
    type: 'external_account',
    credential_source: { url: 'http://127.0.0.1:1106/credential', format: { type: 'json', subject_token_field_name: 'access_token' } },
    universe_domain: 'googleapis.com',
  },
  projectId: '',
});
const destKeyText = await new Promise((resolve, reject) => {
  let data = '';
  createReadStream(process.env.DEST_KEY_FILE, 'utf8').on('data', (c) => (data += c)).on('end', () => resolve(data)).on('error', reject);
});
let destCredentials;
try { destCredentials = JSON.parse(destKeyText); } catch { throw new Error('DEST_KEY_FILE does not parse as JSON'); }
if (destCredentials.type !== 'service_account') throw new Error('DEST_KEY_FILE is not a service_account key');
const destClient = new Storage({ credentials: destCredentials });
const srcBucket = sourceClient.bucket(srcBucketName);
const destBucket = destClient.bucket(DEST_BUCKET_NAME);
console.log(`Source bucket:      ${srcBucketName}`);
console.log(`Destination bucket: ${DEST_BUCKET_NAME}`);
console.log(DRY_RUN ? 'Mode: DRY RUN' : 'Mode: COPY');
const [srcFiles] = await srcBucket.getFiles({ autoPaginate: true });
console.log(`Source objects: ${srcFiles.length}`);
const byPrefix = {};
for (const f of srcFiles) { const prefix = f.name.split('/')[0] || '(root)'; byPrefix[prefix] = (byPrefix[prefix] || 0) + 1; }
console.log('By top-level prefix:', byPrefix);
if (DRY_RUN) { console.log('Dry run done.'); process.exit(0); }
let copied = 0, skipped = 0, failed = 0;
const failures = [];
let idx = 0;
async function copyOne(file) {
  const destFile = destBucket.file(file.name);
  const [srcMeta] = await file.getMetadata();
  const srcSize = Number(srcMeta.size || 0);
  const [destExists] = await destFile.exists();
  if (destExists) { const [destMeta] = await destFile.getMetadata(); if (Number(destMeta.size || 0) === srcSize) { skipped++; return; } }
  await new Promise((resolve, reject) => {
    const read = file.createReadStream();
    const write = destFile.createWriteStream({ resumable: false, metadata: { contentType: srcMeta.contentType || 'application/octet-stream', cacheControl: srcMeta.cacheControl || undefined } });
    read.on('error', reject); write.on('error', reject); write.on('finish', resolve); read.pipe(write);
  });
  copied++;
}
async function worker() {
  while (idx < srcFiles.length) {
    const file = srcFiles[idx++];
    try { await copyOne(file); } catch (err) { failed++; failures.push(`${file.name}: ${err.message}`); }
    if ((copied + skipped + failed) % 50 === 0) console.log(`  progress: ${copied + skipped + failed}/${srcFiles.length} (copied ${copied}, skipped ${skipped}, failed ${failed})`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
const [destFiles] = await destBucket.getFiles({ autoPaginate: true });
console.log('---');
console.log(`Copied: ${copied}  Skipped: ${skipped}  Failed: ${failed}`);
console.log(`Destination objects now: ${destFiles.length} (source: ${srcFiles.length})`);
for (const sample of ['public/bucket-photos/1.jpg', 'public/bucket-photos/100.jpg']) {
  const [exists] = await destBucket.file(sample).exists();
  console.log(`Sample check ${sample}: ${exists ? 'present' : 'MISSING'}`);
}
if (failures.length) { console.log('Failures:'); for (const f of failures.slice(0, 20)) console.log('  ' + f); }
if (failed > 0 || destFiles.length < srcFiles.length) { console.log('RESULT: INCOMPLETE'); process.exit(1); }
console.log('RESULT: COPY COMPLETE');

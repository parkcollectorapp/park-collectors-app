import { readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { ObjectStorageService, objectStorageClient } from '../src/lib/objectStorage';

async function main() {
  const root = new URL('../../../generated-artifacts/november-pin-photos/', import.meta.url);
  const publicRoot = new ObjectStorageService().getPublicObjectSearchPaths()[0];
  const [bucket, ...parts] = publicRoot.replace(/^\/+/, '').split('/');
  const prefix = [...parts.filter(Boolean), 'reference-pins', 'november-2026'].join('/');
  const selected = new Set(process.argv.slice(2));
  const files = (await readdir(root)).filter(name => name.endsWith('.jpg') && name !== 'contact-sheet.jpg' && (!selected.size || selected.has(name)));
  if (selected.size && files.length !== selected.size) throw new Error('One or more requested image files were not found.');
  let verified = 0;
  for (const name of files) {
    const data = await readFile(new URL(name, root));
    const file = objectStorageClient.bucket(bucket).file(`${prefix}/${name}`);
    await file.save(data, { resumable: false, metadata: { contentType: 'image/jpeg', cacheControl: 'public, max-age=86400' } });
    const [readback] = await file.download();
    if (createHash('sha256').update(data).digest('hex') !== createHash('sha256').update(readback).digest('hex')) throw new Error(`Readback mismatch: ${name}`);
    verified++;
  }
  console.log(JSON.stringify({ uploaded: files.length, verified, failures: 0 }));
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });

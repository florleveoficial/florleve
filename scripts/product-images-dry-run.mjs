import { createHash } from 'node:crypto';
import { mkdir, writeFile, appendFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import { createClient } from '@supabase/supabase-js';

export const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
export function decodeImage(value) {
  const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,([A-Za-z0-9+/=\s]+)$/.exec(value);
  if (!match) throw new Error('Unsupported MIME or malformed data URL');
  const encoded = match[2].replace(/\s/g, '');
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) {
    throw new Error('Invalid base64 padding/alphabet');
  }
  const bytes = Buffer.from(encoded, 'base64');
  if (!bytes.length || bytes.toString('base64') !== encoded) throw new Error('Invalid base64 round trip');
  const mime = match[1];
  const signatureOK = {
    'image/png': bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')),
    'image/jpeg': bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255,
    'image/gif': /^(GIF87a|GIF89a)$/.test(bytes.subarray(0, 6).toString('ascii')),
    'image/webp': bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP',
  }[mime];
  if (!signatureOK) throw new Error('Binary signature disagrees with declared MIME');
  return { bytes, mime, ext: { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' }[mime], hash: sha256(bytes) };
}

async function main() {
  const {parseMode,runRealExecutor,getImageId}=await import('./product-images-executor.mjs');
  const mode=parseMode(process.argv.slice(2));
  const imageId=getImageId(process.argv.slice(2));
  const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const env = loadEnv('development', root, '');
  if(mode==='execute') return runRealExecutor({...env,...process.env},imageId);
  return runDryRun({root,env:{...env,...process.env},imageId});
}

export async function runDryRun({root,env,fetchImpl=fetch,imageId=null}) {
  const base = env.VITE_SUPABASE_URL;
  const key = imageId ? (env.SUPABASE_SECRET_KEY || env.VITE_SUPABASE_PUBLISHABLE_KEY) : env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (!base || !key) throw new Error('Supabase public configuration missing');
  const directory = resolve(root, '.phase3-audit.local', new Date().toISOString().replace(/[:.]/g, '-'));
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const backupFile = resolve(directory, 'backup.jsonl');
  await writeFile(backupFile, '', { flag: 'wx', mode: 0o600 });
  const readOnlyFetch = async (input, init = {}) => {
    const method = init.method ?? (input instanceof Request ? input.method : 'GET');
    if (!['GET', 'HEAD'].includes(method.toUpperCase())) throw new Error('Write request blocked by dry-run');
    const headers = new Headers(init.headers);
    if (/^sb_(publishable|secret)_/.test(key) && headers.get('Authorization') === `Bearer ${key}`) headers.delete('Authorization');
    return fetchImpl(input, { ...init, headers, signal: AbortSignal.timeout(60000) });
  };
  const db = createClient(base, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: readOnlyFetch } });
  const columns = 'id,product_id,is_primary,sort_order,created_at,updated_at';
  async function metadata() {
    const rows = [];
    for (let offset = 0; ; offset += 500) {
      let query=db.from('product_images').select(columns).order('id').range(offset, offset + 499);
      if(imageId)query=query.eq('id',imageId);
      const result = await query;
      if (result.error) throw new Error(`Metadata read failed (${result.error.code ?? 'network'})`);
      rows.push(...result.data);
      if (result.data.length < 500) return rows;
    }
  }
  const initial = await metadata();
  let approvedRow=null;
  if(imageId) {
    const {loadBackup}=await import('./product-images-executor.mjs');
    if(!env.PRODUCT_IMAGES_MIGRATION_BACKUP_DIR)throw new Error('Approved backup directory required');
    const approved=(await loadBackup(env.PRODUCT_IMAGES_MIGRATION_BACKUP_DIR)).filter(r=>r.id===imageId);
    if(initial.length!==1 || approved.length!==1)throw new Error('Canary must match exactly one record');
    approvedRow=approved[0];
    const bucket=await db.storage.getBucket('product-images');
    if(bucket.error || !bucket.data?.public)throw new Error('Canary bucket preflight failed');
  }
  const report = { mode: 'dry-run', bucket: 'product-images', access: 'public client subject to RLS', total: initial.length, base64: 0, shortPaths: 0, other: 0, base64Bytes: 0, decodedBytes: 0, minBytes: null, maxBytes: 0, invalid: 0, conflicts: 0, uploads: 0, existingIdentical: 0, storageUnknown: 0, oversized: 0, items: [], groups: [], duplicateGroups: [], snapshotStable: false, backupComplete: false };
  const groups = new Map();
  const hashes = new Map();
  const backupDigest = createHash('sha256');
  for (const meta of initial) {
    const { data: row, error } = await db.from('product_images').select(`${columns},storage_path`).eq('id', meta.id).single();
    if (error) throw new Error(`Image read failed for ${meta.id} (${error.code ?? 'network'})`);
    if (columns.split(',').some((field) => row[field] !== meta[field])) throw new Error('Concurrent image modification; rerun audit');
    if(approvedRow && (row.is_primary!==false || !row.storage_path.startsWith('data:image/') || [...columns.split(','),'storage_path'].some(f=>row[f]!==approvedRow[f])))throw new Error('Canary changed or is not a secondary base64 image');
    const line = JSON.stringify(row) + '\n';
    await appendFile(backupFile, line);
    backupDigest.update(line);
    const item = { ...meta, oldBytes: Buffer.byteLength(row.storage_path ?? ''), classification: null };
    const group = groups.get(row.product_id) ?? { product_id: row.product_id, total: 0, base64: 0, shortPaths: 0, other: 0 };
    groups.set(row.product_id, group);
    group.total++;
    if (!row.storage_path?.startsWith('data:image/')) {
      if (row.storage_path && row.storage_path.length <= 2048 && !/^(data|blob):/i.test(row.storage_path)) {
        report.shortPaths++; group.shortPaths++; item.classification = 'already_short_reference';
      } else { report.other++; group.other++; item.classification = 'unsupported_reference'; }
      report.items.push(item); continue;
    }
    report.base64++; group.base64++;
    report.base64Bytes += item.oldBytes;
    report.minBytes = Math.min(report.minBytes ?? item.oldBytes, item.oldBytes);
    report.maxBytes = Math.max(report.maxBytes, item.oldBytes);
    try {
      const decoded = decodeImage(row.storage_path);
      if (![row.id, row.product_id].every((id) => /^[0-9a-f-]{36}$/i.test(id))) throw new Error('Unsafe identifier for path');
      item.mime = decoded.mime; item.ext = decoded.ext; item.sha256 = decoded.hash;
      item.decodedBytes = decoded.bytes.length;
      item.futurePath = `products/${row.product_id}/${row.id}.${decoded.ext}`;
      item.futurePathBytes = Buffer.byteLength(item.futurePath);
      report.decodedBytes += item.decodedBytes;
      const ids = hashes.get(decoded.hash) ?? []; ids.push(row.id); hashes.set(decoded.hash, ids);
      item.withinBucketLimit = item.decodedBytes <= 5242880;
      if (!item.withinBucketLimit) report.oversized++;
      const url = `${base}/storage/v1/object/public/product-images/${item.futurePath}`;
      const response = await readOnlyFetch(url);
      item.storageHTTP = response.status;
      if (response.ok) {
        const stored = Buffer.from(await response.arrayBuffer());
        item.storageSha256 = sha256(stored);
        item.classification = stored.length === item.decodedBytes && item.storageSha256 === item.sha256 ? 'B_same_content' : 'C_conflict';
        if (item.classification === 'B_same_content') report.existingIdentical++; else report.conflicts++;
      } else {
        const failure = await response.json().catch(() => ({}));
        const missing = response.status===404 && /^(Object not found|The resource was not found)$/i.test(failure.message ?? '');
        item.classification = missing ? 'A_upload_required' : 'storage_unverified';
        if (missing) report.uploads++; else report.storageUnknown++;
      }
    } catch (error) {
      item.classification = item.sha256 ? 'storage_unverified' : 'D_invalid_base64';
      item.error = item.sha256 ? 'Storage verification failed' : error.message;
      if (item.sha256) report.storageUnknown++; else report.invalid++;
    }
    report.items.push(item);
  }
  report.groups = [...groups.values()];
  report.duplicateGroups = [...hashes].filter(([,ids]) => ids.length > 1).map(([hash,ids]) => ({hash,ids}));
  report.duplicateExtraFiles = report.duplicateGroups.reduce((n,g) => n + g.ids.length - 1, 0);
  report.meanBytes = report.base64 ? report.base64Bytes / report.base64 : 0;
  report.snapshotStable = JSON.stringify(initial) === JSON.stringify(await metadata());
  if(imageId) {report.canaryImageId=imageId;report.approvedBackupValid=true;report.bucketAccessible=true;
    report.access=env.SUPABASE_SECRET_KEY ? 'backend administrative client, read-only audit' : 'public client subject to RLS';}
  report.backupComplete = true;
  report.backupSha256 = backupDigest.digest('hex');
  // This REST audit cannot establish administrative completeness or approve migration.
  report.adminCountsValidated = false;
  report.approvedBackupMatchesAdmin = false;
  report.dryRunPass = report.adminCountsValidated && report.approvedBackupMatchesAdmin && report.snapshotStable && !report.invalid && !report.conflicts && !report.storageUnknown && !report.oversized && !report.other;
  await writeFile(resolve(directory, 'report.json'), JSON.stringify(report, null, 2), { flag:'wx', mode:0o600 });
  console.log(JSON.stringify({directory, ...report}, null, 2));
  if (!report.dryRunPass) process.exitCode = 1;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error.message === 'Real migration not authorized.' ? error.message : 'Migration tool stopped. Check configuration/backup and the local journal; do not assume an interrupted write was not committed.');
    process.exitCode = 1;
  });
}

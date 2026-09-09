import { readFile, open } from 'node:fs/promises';
import { resolve } from 'node:path';
import { decodeImage, sha256 } from './product-images-dry-run.mjs';

export function parseMode(args) {
  getImageId(args);
  args=args.filter((a,i)=>a!=='--image-id' && args[i-1]!=='--image-id');
  const execute = args.includes('--execute');
  const confirm = args.includes('--confirm-product-images-migration');
  if (execute !== confirm) throw new Error('Real migration not authorized.');
  const allowed = new Set(['--execute', '--confirm-product-images-migration', '--dry-run']);
  if (args.some(a => !allowed.has(a)) || (execute && args.includes('--dry-run'))) throw new Error('Invalid migration arguments.');
  return execute ? 'execute' : 'dry-run';
}

export function getImageId(args) {
  const positions=args.flatMap((arg,i)=>arg==='--image-id'?[i]:[]);
  if (!positions.length) return null;
  const value=args[positions[0]+1];
  if(positions.length!==1 || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value??'')) throw new Error('Invalid --image-id');
  return value.toLowerCase();
}

const fields = ['id','product_id','storage_path','is_primary','sort_order','created_at','updated_at'];
const stable = ['id','product_id','is_primary','sort_order','created_at'];
const timestamp = value => value.replace(/(?:\.(\d+))?(?:Z|\+00:00)$/, (_, fraction = '') => `.${fraction.padEnd(6,'0')}Z`);
function equalField(a,b,key) { return key.endsWith('_at') ? timestamp(a[key]) === timestamp(b[key]) : a[key] === b[key]; }
function invariant(before, after) { return after && stable.every(key => equalField(before,after,key)); }
const legacy = row => typeof row.storage_path === 'string' && row.storage_path.startsWith('data:image/');
function target(row) {
  if (![row.id,row.product_id].every(id => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id))) throw new Error('Invalid identifier');
  const decoded = decodeImage(row.storage_path);
  if (decoded.bytes.length > 5242880) throw new Error('Image exceeds 5 MB');
  return { ...decoded, path: `products/${row.product_id}/${row.id}.${decoded.ext}` };
}
function matches(bytes, image) { return bytes !== null && bytes.length === image.bytes.length && sha256(bytes) === image.hash; }

export async function loadBackup(directory) {
  const report = JSON.parse(await readFile(resolve(directory,'report.json'),'utf8'));
  const bytes = await readFile(resolve(directory,'backup.jsonl'));
  if (!report.backupComplete || !report.snapshotStable || !report.dryRunPass || report.bucket !== 'product-images' || sha256(bytes) !== report.backupSha256) throw new Error('Invalid backup checksum/report');
  const rows = bytes.toString('utf8').trim().split('\n').map(line => JSON.parse(line));
  if (rows.length !== report.total || rows.filter(legacy).length !== report.base64 || new Set(rows.map(r=>r.id)).size !== rows.length || rows.some(r=>fields.some(f=>!Object.hasOwn(r,f)))) throw new Error('Invalid backup records/count');
  if (rows.some(r => typeof r.storage_path !== 'string' || typeof r.created_at !== 'string' || typeof r.updated_at !== 'string' || typeof r.is_primary !== 'boolean' || !Number.isInteger(r.sort_order))) throw new Error('Invalid backup field types');
  return rows;
}

// All effects are injected. Tests supply in-memory adapters only.
export async function executeMigration({ db, storage, backup, journal, onlyImageId=null }) {
  const counters = Object.fromEntries(['total_scanned','already_migrated','needs_migration','uploaded','reused_existing','updated','skipped','conflicts','failed','orphan_objects_detected'].map(k=>[k,0]));
  let imageId = null, stage = 'preflight', objectPath = null, uploaded = false, updateAttempted = false;
  try {
    await storage.checkBucket();
    if(onlyImageId) {
      backup=backup.filter(r=>r.id===onlyImageId);
      if(backup.length!==1)throw new Error('Canary must match exactly one backup record');
    } else {
      const ids = await db.listIds();
      if (ids.length !== backup.length || ids.some(id=>!backup.some(r=>r.id===id))) throw new Error('Dataset differs from backup');
    }
    const candidates=[];
    // Complete preflight for ALL rows before the first upload.
    for (const original of backup) {
      imageId=original.id;
      const row=await db.read(original.id);
      counters.total_scanned++;
      if (!invariant(original,row)) throw new Error('Metadata differs from backup');
      if (!legacy(row)) {
        if (legacy(original)) {
          const image=target(original);
          if (row.storage_path!==image.path || !matches(await storage.download(image.path),image)) throw new Error('Partial migration cannot be verified');
        } else if (row.storage_path!==original.storage_path || !row.storage_path || row.storage_path.length>2048 || /^(data|blob):/i.test(row.storage_path)) throw new Error('Unexpected reference');
        counters.already_migrated++; counters.skipped++; continue;
      }
      if (!fields.every(key=>equalField(original,row,key))) throw new Error('Concurrent edit detected');
      const image=target(row);
      const existing=await storage.download(image.path);
      if (existing!==null && !matches(existing,image)) { counters.conflicts++; throw new Error('CONFLICT'); }
      candidates.push({row,image}); counters.needs_migration++;
    }
    if(onlyImageId && candidates.length!==1)throw new Error('Canary must have exactly one base64 candidate');
    await journal({event:'preflight_pass',...counters});
    for (const candidate of candidates) {
      imageId=candidate.row.id; objectPath=candidate.image.path; uploaded=false; updateAttempted=false;
      stage='read';
      const row=await db.read(imageId);
      if (!row || !fields.every(key=>equalField(candidate.row,row,key))) throw new Error('Concurrent edit detected');
      const image=target(row);
      stage='check_object';
      const existing=await storage.download(image.path);
      if (existing!==null) {
        if (!matches(existing,image)) { counters.conflicts++; throw new Error('CONFLICT'); }
        counters.reused_existing++;
      } else {
        stage='upload';
        await journal({event:'upload_intent',image_id:imageId,path:image.path,sha256:image.hash});
        await storage.upload(image.path,image.bytes,image.mime); uploaded=true; counters.uploaded++;
      }
      stage='verify_object';
      if (!matches(await storage.download(image.path),image)) throw new Error('Post-upload hash/size mismatch');
      await journal({event:'object_verified',image_id:imageId,path:image.path,sha256:image.hash,bytes:image.bytes.length});
      stage='update'; updateAttempted=true;
      // Adapter commits only after validating the reread inside the transaction.
      await db.replace(row,image.path,after=> {
        if (!invariant(row,after) || after.storage_path!==image.path || legacy(after)) throw new Error('Post-update invariant failed');
      });
      stage='reread';
      const after=await db.read(imageId);
      if (!invariant(row,after) || after.storage_path!==image.path || legacy(after)) throw new Error('Post-update reread failed');
      counters.updated++;
      await journal({event:'updated',image_id:imageId,path:image.path,updated_at:after.updated_at});
    }
    return {ok:true,counters};
  } catch {
    counters.failed++;
    let event='STOP_ON_ERROR';
    if (uploaded && stage==='update') { counters.orphan_objects_detected++; event='ORPHAN STORAGE OBJECT'; }
    // Never print raw transport/SQL errors, query parameters or image contents.
    const failure={event,image_id:imageId,stage,path:objectPath,update_outcome_requires_reconciliation:updateAttempted,
      object_outcome_requires_reconciliation:stage==='upload' || uploaded};
    await journal(failure);
    return {ok:false,counters,failure};
  }
}

export async function runRealExecutor(env, onlyImageId=null) {
  // This entry point is reached by CLI only after both flags passed parseMode.
  const databaseUrl=env.PRODUCT_IMAGES_MIGRATION_DATABASE_URL;
  const secret=env.SUPABASE_SECRET_KEY;
  const url=env.SUPABASE_URL || env.VITE_SUPABASE_URL;
  const directory=env.PRODUCT_IMAGES_MIGRATION_BACKUP_DIR;
  if (!databaseUrl || !secret || !url || !directory) throw new Error('Migration credentials/backup directory missing');
  const backup=await loadBackup(directory);
  const {createAdapters}=await import('./product-images-migration-adapters.mjs');
  const journalFile=await open(resolve(directory,`execute-${Date.now()}.jsonl`),'wx',0o600);
  let adapters;
  try {
    adapters=await createAdapters({databaseUrl,secret,url,sslCaPath:env.PRODUCT_IMAGES_MIGRATION_SSL_CA_PATH});
    const journal=async entry=>{await journalFile.write(JSON.stringify(entry)+'\n');await journalFile.sync();};
    const result=await executeMigration({...adapters,backup,journal,onlyImageId});
    console.log(JSON.stringify(result));
    if (!result.ok) process.exitCode=1;
  } finally { await adapters?.close(); await journalFile.close(); }
}

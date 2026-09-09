import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {sha256} from './product-images-dry-run.mjs';

// Explicitly supplied checksum pins the snapshot approved for this preflight.
// Creating a snapshot does not authorize execution or approve its checksum.
export async function loadApprovedSnapshot(directory,expectedHash){
  if(!directory||! /^[a-f0-9]{64}$/.test(expectedHash??''))throw Error('Approved snapshot directory and checksum required');
  const bytes=await readFile(resolve(directory,'backup.jsonl'));
  const report=JSON.parse(await readFile(resolve(directory,'report.json'),'utf8'));
  if(sha256(bytes)!==expectedHash||report.backupSha256!==expectedHash||!report.backupComplete||!report.snapshotStable||report.bucket!=='product-images')throw Error('Snapshot checksum/report mismatch');
  const rows=bytes.toString('utf8').trim().split('\n').map(JSON.parse);
  const fields=['id','product_id','storage_path','is_primary','sort_order','created_at','updated_at'];
  if(new Set(rows.map(r=>r.id)).size!==rows.length||rows.some(r=>fields.some(k=>!Object.hasOwn(r,k))||typeof r.storage_path!=='string'||typeof r.created_at!=='string'||typeof r.updated_at!=='string'||typeof r.is_primary!=='boolean'||!Number.isInteger(r.sort_order)))throw Error('Invalid snapshot rows');
  const counts={total:rows.length,base64:rows.filter(r=>r.storage_path.startsWith('data:image/')).length,shortPaths:rows.filter(r=>r.storage_path.length>0&&r.storage_path.length<=2048&&!/^(data|blob):/i.test(r.storage_path)).length};
  if(Object.keys(counts).some(k=>counts[k]!==report[k])||counts.base64+counts.shortPaths!==counts.total)throw Error('Snapshot counts mismatch');
  return {rows,counts};
}

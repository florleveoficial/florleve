import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import pg from 'pg';
import {createAdapters} from './product-images-migration-adapters.mjs';
import {validateCA,requireReadSQL,requireReadHTTP} from './product-images-preflight-guards.mjs';
import {loadBackup} from './product-images-executor.mjs';
import {sha256,decodeImage} from './product-images-dry-run.mjs';
const root=process.cwd(),env=process.env;
const oldDir=resolve(root,'.phase3-audit.local/2026-09-09T00-45-30-964Z');
const oldHash='2bf4add769727cfebf2d6e2f94b3e654ba835464209e249614e54f9f940c6030';
const fields=['id','product_id','storage_path','is_primary','sort_order','created_at','updated_at'];
const counts=rows=>({total:rows.length,base64:rows.filter(r=>r.storage_path.startsWith('data:image/')).length,shortPaths:rows.filter(r=>r.storage_path.length>0&&r.storage_path.length<=2048&&!/^(data|blob):/i.test(r.storage_path)).length});
let client,adapters,stage='backup';const report={remote_writes:0,canary_executed:false};
class ReadOnlyClient extends pg.Client{
 constructor(options){super({...options,options:'-c timezone=UTC -c default_transaction_read_only=on'});client=this;}
 query(sql,params){requireReadSQL(sql);return super.query(sql,params);}
}
const originalFetch=globalThis.fetch;
globalThis.fetch=(input,init={})=>{requireReadHTTP(init.method??(input instanceof Request?input.method:'GET'));return originalFetch(input,init);};
try{
 const old=await loadBackup(oldDir);
 if(sha256(await readFile(resolve(oldDir,'backup.jsonl')))!==oldHash)throw Error('Backup checksum mismatch');
 report.old=counts(old);
 stage='connection';await validateCA(env.PRODUCT_IMAGES_MIGRATION_SSL_CA_PATH);
 adapters=await createAdapters({databaseUrl:env.PRODUCT_IMAGES_MIGRATION_DATABASE_URL,secret:env.SUPABASE_SECRET_KEY,url:env.SUPABASE_URL||env.VITE_SUPABASE_URL,sslCaPath:env.PRODUCT_IMAGES_MIGRATION_SSL_CA_PATH,Client:ReadOnlyClient});
 if(client.connection.stream.authorized!==true)throw Error('TLS verification failed');
 const visibility=(await client.query("SELECT row_security_active('public.product_images'::regclass) AS images, row_security_active('storage.objects'::regclass) AS objects")).rows[0];
 if(visibility.images||visibility.objects)throw Error('RLS visibility');
 const sql='SELECT row_to_json(p) AS row FROM (SELECT id,product_id,storage_path,is_primary,sort_order,created_at,updated_at FROM public.product_images ORDER BY id) p';
 const current=(await client.query(sql)).rows.map(r=>r.row);
 report.current=counts(current);
 const missing=old.filter(r=>!current.some(c=>c.id===r.id));
 const added=current.filter(r=>!old.some(o=>o.id===r.id));
 stage='reconciliation';
 if(JSON.stringify(report.old)!==JSON.stringify({total:14,base64:12,shortPaths:2})||JSON.stringify(report.current)!==JSON.stringify({total:13,base64:12,shortPaths:1})||missing.length!==1||added.length||missing[0].storage_path.startsWith('data:image/'))throw Error('Unexpected set difference');
 const stamp=s=>s.replace(/(?:\.(\d+))?(?:Z|\+00:00)$/,(_,n='')=>`.${n.padEnd(6,'0')}Z`);
 for(const row of current){const saved=old.find(o=>o.id===row.id);if(fields.some(k=>k.endsWith('_at')?stamp(row[k])!==stamp(saved[k]):row[k]!==saved[k]))throw Error('Remaining row changed');}
 report.missing={...missing[0],storage_path_type:'SHORT_PATH'};
 report.missing_matches_requested_product=missing[0].product_id==='4599aaf5-a081-41f3-8b29-47fa7476c30a';
 report.base64_lost=0;report.short_paths_lost=1;
 stage='missing_storage';await adapters.storage.checkBucket();
 let objectPath=missing[0].storage_path;
 if(/^https?:/.test(objectPath)){
  const parsed=new URL(objectPath),base=new URL(env.SUPABASE_URL||env.VITE_SUPABASE_URL);
  const prefix='/storage/v1/object/public/product-images/';
  if(parsed.origin!==base.origin||!parsed.pathname.startsWith(prefix))throw Error('Unrecognized storage reference');
  objectPath=decodeURIComponent(parsed.pathname.slice(prefix.length));
 }
 const objects=(await client.query('SELECT count(*)::int AS count FROM storage.objects WHERE bucket_id=$1 AND name=$2',['product-images',objectPath])).rows[0].count;
 report.missing_object_storage_status=objects===0?'DB_DELETED_STORAGE_DELETED':objects===1?'DB_DELETED_STORAGE_ORPHAN':'OUTRO';
 report.storage_evidence='backend bucket GET and administrative storage.objects exact lookup, RLS inactive';
 stage='canary';const canaries=current.filter(r=>r.id==='538746fe-20a0-4518-b3d1-72b088b2b141');
 if(canaries.length!==1)throw Error('Canary count');const canary=canaries[0];
 if(canary.product_id!=='d7812509-2cd4-4480-be1c-632f7f91ca76'||canary.is_primary!==false||canary.sort_order!==1||!canary.storage_path.startsWith('data:image/'))throw Error('Canary metadata');
 if(decodeImage(canary.storage_path).hash!=='810fc0e368cb8d41024f68846f03ef6d733bd8d4dee8ba82e6b68d1d506e73bb')throw Error('Canary hash');
 report.canary_exists=true;report.canary_base64=true;report.canary_hash='PASS';
 stage='snapshot_stability';
 if(JSON.stringify(current)!==JSON.stringify((await client.query(sql)).rows.map(r=>r.row)))throw Error('Concurrent change');
 stage='local_snapshot';
 const directory=resolve(root,'.phase3-audit.local',new Date().toISOString().replace(/[:.]/g,'-')+'-reconciled');
 await mkdir(directory,{recursive:false,mode:0o700});
 const bytes=Buffer.from(current.map(r=>JSON.stringify(r)+'\n').join(''));
 await writeFile(resolve(directory,'backup.jsonl'),bytes,{flag:'wx',mode:0o600});
 const digest=sha256(await readFile(resolve(directory,'backup.jsonl')));
 if(digest!==sha256(bytes))throw Error('Snapshot verification');
 const manifest={bucket:'product-images',...counts(current),backupSha256:digest,backupComplete:true,snapshotStable:true,source:'administrative PostgreSQL; verified TLS; RLS inactive',approvalRequired:true,dryRunPass:false};
 await writeFile(resolve(directory,'report.json'),JSON.stringify(manifest,null,2),{flag:'wx',mode:0o600});
 report.new_backup_created=true;report.new_backup_directory=directory;report.new_backup_sha256=digest;
 report.old_backup_preserved=sha256(await readFile(resolve(oldDir,'backup.jsonl')))===oldHash;
 await writeFile(resolve(directory,'reconciliation.json'),JSON.stringify(report,null,2),{flag:'wx',mode:0o600});
}catch{report.failed_stage=stage;process.exitCode=1;}
finally{await adapters?.close();globalThis.fetch=originalFetch;console.log(JSON.stringify(report,null,2));}

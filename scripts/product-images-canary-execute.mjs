import pg from 'pg';
import {open} from 'node:fs/promises';
import {resolve} from 'node:path';
import {parseMode,getImageId,executeMigration} from './product-images-executor.mjs';
import {loadApprovedSnapshot} from './product-images-snapshot.mjs';
import {createAdapters} from './product-images-migration-adapters.mjs';
import {validateCA} from './product-images-preflight-guards.mjs';
import {decodeImage,sha256} from './product-images-dry-run.mjs';
const id='538746fe-20a0-4518-b3d1-72b088b2b141';
const product='d7812509-2cd4-4480-be1c-632f7f91ca76';
const path=`products/${product}/${id}.png`;
const hash='810fc0e368cb8d41024f68846f03ef6d733bd8d4dee8ba82e6b68d1d506e73bb';
const env=process.env;
const fields=['id','product_id','storage_path','is_primary','sort_order','created_at','updated_at'];
const stamp=s=>s.replace(/(?:\.(\d+))?(?:Z|\+00:00)$/,(_,n='')=>`.${n.padEnd(6,'0')}Z`);
const equal=(a,b)=>!!a&&!!b&&fields.every(k=>k.endsWith('_at')?stamp(a[k])===stamp(b[k]):a[k]===b[k]);
let client,adapters,journalFile,stage='authorization';
const report={canary_executed:false};
class Client extends pg.Client{constructor(options){super(options);client=this;}}
try{
 const args=process.argv.slice(2);
 if(parseMode(args)!=='execute'||getImageId(args)!==id)throw Error('Single canary authorization required');
 const directory=resolve('.phase3-audit.local/2026-09-09T02-48-50-067Z-reconciled');
 const {rows:backup}=await loadApprovedSnapshot(directory,'bb2702f7049874620b807abd8e4ff843007bf5343f9d19ca0228d26c2d8758c3');
 await validateCA(env.PRODUCT_IMAGES_MIGRATION_SSL_CA_PATH);
 stage='connection';
 adapters=await createAdapters({databaseUrl:env.PRODUCT_IMAGES_MIGRATION_DATABASE_URL,secret:env.SUPABASE_SECRET_KEY,url:env.SUPABASE_URL||env.VITE_SUPABASE_URL,sslCaPath:env.PRODUCT_IMAGES_MIGRATION_SSL_CA_PATH,Client});
 if(client.connection.stream.authorized!==true)throw Error('TLS failed');
 const visibility=(await client.query("SELECT row_security_active('public.product_images'::regclass) AS images, row_security_active('storage.objects'::regclass) AS objects")).rows[0];
 if(visibility.images||visibility.objects)throw Error('Administrative visibility required');
 const readAll=async()=>(await client.query('SELECT row_to_json(p) AS row FROM public.product_images p ORDER BY id')).rows.map(r=>r.row);
 const checkSnapshot=async()=>{const rows=await readAll();if(rows.length!==backup.length||backup.some(b=>!equal(b,rows.find(r=>r.id===b.id))))throw Error('Snapshot mismatch');return rows;};
 stage='immediate_preflight';await checkSnapshot();
 const selected=backup.filter(r=>r.id===id);
 if(selected.length!==1)throw Error('Candidate count');
 const before=selected[0],decoded=decodeImage(before.storage_path);
 if(before.product_id!==product||before.is_primary!==false||before.sort_order!==1||decoded.mime!=='image/png'||decoded.bytes.length!==1751688||decoded.hash!==hash)throw Error('Canary mismatch');
 const objectCount=async()=>(await client.query('SELECT count(*)::int AS count FROM storage.objects WHERE bucket_id=$1 AND name=$2',['product-images',path])).rows[0].count;
 await adapters.storage.checkBucket();
 if(await objectCount()!==0)throw Error('PATH_FREE required');
 journalFile=await open(resolve(directory,`canary-execute-${Date.now()}.jsonl`),'wx',0o600);
 const journal=async entry=>{await journalFile.write(JSON.stringify(entry)+'\n');await journalFile.sync();};
 let uploaded=false,updates=0;
 const storage={
 checkBucket:()=>adapters.storage.checkBucket(),
 download:async p=>{if(p!==path)throw Error('Unauthorized path');if(!uploaded){if(await objectCount()!==0)throw Error('Destination changed');return null;}return adapters.storage.download(p);},
 upload:async(p,bytes,mime)=>{
  if(uploaded||p!==path||sha256(bytes)!==hash||mime!=='image/png')throw Error('Unauthorized upload');
  await checkSnapshot();if(await objectCount()!==0)throw Error('Destination changed');
  await adapters.storage.upload(p,bytes,mime);uploaded=true;
 }
 };
 const db={read:async candidate=>{if(candidate!==id)throw Error('Unauthorized row');return adapters.db.read(candidate);},replace:async(row,p,validate)=>{
  if(updates||row.id!==id||p!==path||!uploaded)throw Error('Unauthorized update');
  await checkSnapshot();await adapters.db.replace(row,p,validate);updates++;
 }};
 stage='execute';
 const result=await executeMigration({db,storage,backup,journal,onlyImageId:id});
 report.result=result;
 if(!result.ok)throw Error('Executor stopped');
 report.canary_executed=true;
 stage='post_validation';
 const remote=await adapters.storage.download(path),after=await adapters.db.read(id),all=await readAll();
 report.remote_bytes=remote?.length;report.local_sha256=decoded.hash;report.storage_sha256=remote?sha256(remote):null;
 report.hash_match=report.storage_sha256===hash&&remote.length===1751688;
 report.after={...after,storage_path:after.storage_path.startsWith('data:')?'BASE64_REDACTED':after.storage_path};
 report.updated_at_before=before.updated_at;
 report.other_images_changed=backup.filter(b=>b.id!==id&&!equal(b,all.find(r=>r.id===b.id))).length+all.filter(r=>!backup.some(b=>b.id===r.id)).length;
 report.metadata_preserved=['id','product_id','is_primary','sort_order','created_at'].every(k=>k.endsWith('_at')?stamp(before[k])===stamp(after[k]):before[k]===after[k]);
 report.pass=report.hash_match&&report.metadata_preserved&&after.storage_path===path&&report.other_images_changed===0&&result.counters.updated===1&&result.counters.uploaded===1;
 await journal({event:'final_validation',...report});
 if(!report.pass)throw Error('Final validation failed');
}catch{report.failed_stage=stage;process.exitCode=1;}
finally{await adapters?.close();await journalFile?.close();console.log(JSON.stringify(report,null,2));}

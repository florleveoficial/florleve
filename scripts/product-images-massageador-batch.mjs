import pg from 'pg';
import {fileURLToPath} from 'node:url';
import {mkdir,writeFile,open} from 'node:fs/promises';
import {resolve} from 'node:path';
import {executeMigration} from './product-images-executor.mjs';
import {loadApprovedSnapshot} from './product-images-snapshot.mjs';
import {createAdapters} from './product-images-migration-adapters.mjs';
import {validateCA} from './product-images-preflight-guards.mjs';
import {decodeImage,sha256} from './product-images-dry-run.mjs';
export const product='6df38c4c-1aad-4572-b466-e3bb4f3b2887';
const canary='538746fe-20a0-4518-b3d1-72b088b2b141';
const fields=['id','product_id','storage_path','is_primary','sort_order','created_at','updated_at'];
const stamp=s=>s.replace(/(?:\.(\d+))?(?:Z|\+00:00)$/,(_,n='')=>`.${n.padEnd(6,'0')}Z`);
const equal=(a,b)=>!!a&&!!b&&fields.every(k=>k.endsWith('_at')?stamp(a[k])===stamp(b[k]):a[k]===b[k]);
const counts=rows=>({total:rows.length,base64:rows.filter(r=>r.storage_path.startsWith('data:image/')).length,shortPaths:rows.filter(r=>r.storage_path.length>0&&r.storage_path.length<=2048&&!/^(data|blob):/i.test(r.storage_path)).length});
export function selectMassageador(rows){
 const global=counts(rows),massageador=rows.filter(r=>r.product_id===product),kc=counts(massageador);
 if(global.total!==13||global.base64!==8||global.shortPaths!==5||kc.total!==9||kc.base64!==8||kc.shortPaths!==1||new Set(rows.map(r=>r.id)).size!==13)throw Error('Counts mismatch');

 return massageador.filter(r=>r.storage_path.startsWith('data:image/')).map(row=>{
  if(!/^[0-9a-f-]{36}$/.test(row.id))throw Error('Invalid ID');
  const image=decodeImage(row.storage_path);
  if(image.bytes.length>5242880)throw Error('Oversized');
  return {row,image,path:`products/${product}/${row.id}.${image.ext}`};
 });
}
async function main(){
 const env=process.env,args=process.argv.slice(2),execute=args[0]==='--execute';
 if(JSON.stringify(args)!==JSON.stringify(execute?['--execute','--confirm-product-images-migration','--product-id',product]:['--prepare','--product-id',product]))throw Error('Invalid explicit Massageador scope');
 let client,adapters,journalFile,stage='connection';const report={pass:false,uploads:0,hashes:0,updates:0};
 class Client extends pg.Client{constructor(options){super({...options,...(!execute?{options:'-c timezone=UTC -c default_transaction_read_only=on'}:{})});client=this;}}
 try{
 await validateCA(env.PRODUCT_IMAGES_MIGRATION_SSL_CA_PATH);
 adapters=await createAdapters({databaseUrl:env.PRODUCT_IMAGES_MIGRATION_DATABASE_URL,secret:env.SUPABASE_SECRET_KEY,url:env.SUPABASE_URL||env.VITE_SUPABASE_URL,sslCaPath:env.PRODUCT_IMAGES_MIGRATION_SSL_CA_PATH,Client});
 if(client.connection.stream.authorized!==true)throw Error('TLS failed');
 report.tls='PASS';report.database_connection='PASS';
 const visibility=(await client.query("SELECT row_security_active('public.product_images'::regclass) AS images, row_security_active('storage.objects'::regclass) AS objects")).rows[0];
 if(visibility.images||visibility.objects)throw Error('RLS visibility');
 const readAll=async()=>(await client.query('SELECT row_to_json(p) AS row FROM (SELECT id,product_id,storage_path,is_primary,sort_order,created_at,updated_at FROM public.product_images ORDER BY id) p')).rows.map(r=>r.row);
 const objectCount=async path=>(await client.query('SELECT count(*)::int AS count FROM storage.objects WHERE bucket_id=$1 AND name=$2',['product-images',path])).rows[0].count;
 stage='snapshot';let backup,directory;
 if(execute){directory=env.PRODUCT_IMAGES_MIGRATION_BACKUP_DIR;backup=(await loadApprovedSnapshot(directory,env.PRODUCT_IMAGES_MIGRATION_BACKUP_SHA256)).rows;}
 else backup=await readAll();
 const expected=new Map(backup.map(r=>[r.id,r]));
 const checkSnapshot=async()=>{const rows=await readAll();if(rows.length!==expected.size||rows.some(r=>!equal(r,expected.get(r.id))))throw Error('Snapshot changed');return rows;};
 await checkSnapshot();
 const candidates=selectMassageador(backup);
 report.global_before=counts(backup);report.massageador_before=counts(backup.filter(r=>r.product_id===product));
 report.candidates=candidates.map(({row,image,path})=>({image_id:row.id,is_primary:row.is_primary,sort_order:row.sort_order,MIME:image.mime,decodedBytes:image.bytes.length,SHA256:image.hash,futurePath:path}));
 stage='storage_preflight';await adapters.storage.checkBucket();
 for(const c of candidates)if(await objectCount(c.path)!==0)throw Error('PATH_FREE required');
 if(!execute){
  await checkSnapshot();directory=resolve('.phase3-audit.local',new Date().toISOString().replace(/[:.]/g,'-')+'-massageador');await mkdir(directory,{mode:0o700});
  const bytes=Buffer.from(backup.map(r=>JSON.stringify(r)+'\n').join('')),digest=sha256(bytes);
  await writeFile(resolve(directory,'backup.jsonl'),bytes,{flag:'wx',mode:0o600});
  await writeFile(resolve(directory,'report.json'),JSON.stringify({bucket:'product-images',...counts(backup),backupSha256:digest,backupComplete:true,snapshotStable:true,source:'administrative PostgreSQL; verified TLS',dryRunPass:false},null,2),{flag:'wx',mode:0o600});
  await loadApprovedSnapshot(directory,digest);
  report.snapshot_directory=directory;report.snapshot_sha256=digest;report.pass=true;
  await writeFile(resolve(directory,'prepare.json'),JSON.stringify(report,null,2),{flag:'wx',mode:0o600});
 }else{
  journalFile=await open(resolve(directory,`massageador-execute-${Date.now()}.jsonl`),'wx',0o600);
  const journal=async e=>{await journalFile.write(JSON.stringify(e)+'\n');await journalFile.sync();};
  stage='execute';
  for(const candidate of candidates){
   const {row,image,path}=candidate;let uploaded=false,updated=false;
   const storage={checkBucket:()=>adapters.storage.checkBucket(),download:async p=>{
    if(p!==path)throw Error('Unauthorized path');if(!uploaded){if(await objectCount(path)!==0)throw Error('Destination changed');return null;}
    return adapters.storage.download(p);
   },upload:async(p,bytes,mime)=>{
    if(uploaded||p!==path||sha256(bytes)!==image.hash||mime!==image.mime)throw Error('Unauthorized upload');
    await checkSnapshot();if(await objectCount(path)!==0)throw Error('Destination changed');
    await adapters.storage.upload(p,bytes,mime);uploaded=true;report.uploads++;
   }};
   const db={read:async id=>{if(id!==row.id)throw Error('Unauthorized row');return adapters.db.read(id);},replace:async(before,p,validate)=>{
    if(updated||before.id!==row.id||before.product_id!==product||p!==path||!uploaded)throw Error('Unauthorized update');
    await checkSnapshot();await adapters.db.replace(before,p,validate);updated=true;report.updates++;
    expected.set(row.id,await adapters.db.read(row.id));
   }};
   const result=await executeMigration({db,storage,backup,journal,onlyImageId:row.id});
   if(!result.ok){report.failure=result.failure;throw Error('STOP_ON_ERROR');}
   const remote=await adapters.storage.download(path);
   if(!remote||remote.length!==image.bytes.length||sha256(remote)!==image.hash)throw Error('Remote hash mismatch');
   report.hashes++;await checkSnapshot();
  }
  stage='final_validation';const all=await checkSnapshot();
  report.global_after=counts(all);report.massageador_after=counts(all.filter(r=>r.product_id===product));
  report.other_products_changed=backup.filter(b=>b.product_id!==product&&!equal(b,all.find(r=>r.id===b.id))).length;
  report.canary_unchanged=equal(backup.find(r=>r.id===canary),all.find(r=>r.id===canary));
  report.metadata_preserved=backup.every(b=>{const a=all.find(r=>r.id===b.id);return ['id','product_id','is_primary','sort_order','created_at'].every(k=>k.endsWith('_at')?stamp(b[k])===stamp(a[k]):b[k]===a[k]);});
  report.pass=report.uploads===8&&report.hashes===8&&report.updates===8&&report.global_after.total===13&&report.global_after.base64===0&&report.global_after.shortPaths===13&&report.massageador_after.total===9&&report.massageador_after.base64===0&&report.massageador_after.shortPaths===9&&report.other_products_changed===0&&report.canary_unchanged&&report.metadata_preserved;
  await journal({event:'final_validation',...report});if(!report.pass)throw Error('Final validation failed');
 }
 }catch{report.failed_stage=stage;process.exitCode=1;}
 finally{await adapters?.close();await journalFile?.close();console.log(JSON.stringify(report,null,2));}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url))main().catch(()=>{console.error('Massageador batch aborted before execution');process.exitCode=1;});

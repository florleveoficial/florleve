import pg from 'pg';
import {createAdapters} from './product-images-migration-adapters.mjs';
import {validateCA,requireReadSQL,requireReadHTTP} from './product-images-preflight-guards.mjs';
import {loadApprovedSnapshot} from './product-images-snapshot.mjs';
import {decodeImage,sha256} from './product-images-dry-run.mjs';
const env=process.env,report={remote_writes:0,pass:false};let client,adapters,stage='backup';
class Client extends pg.Client{constructor(options){super({...options,options:'-c timezone=UTC -c default_transaction_read_only=on'});client=this;}query(sql,args){requireReadSQL(sql);return super.query(sql,args);}}
const nativeFetch=globalThis.fetch;globalThis.fetch=(input,init={})=>{requireReadHTTP(init.method??(input instanceof Request?input.method:'GET'));return nativeFetch(input,init);};
const counts=rows=>{const base64=rows.filter(r=>r.storage_path?.startsWith('data:image/')).length,short_paths=rows.filter(r=>typeof r.storage_path==='string'&&r.storage_path.length>0&&r.storage_path.length<=2048&&!/^(data|blob):/i.test(r.storage_path)).length;return {total:rows.length,base64,short_paths,other:rows.length-base64-short_paths};};
try{
 const {rows:backup}=await loadApprovedSnapshot('.phase3-audit.local/2026-09-09T02-48-50-067Z-reconciled','bb2702f7049874620b807abd8e4ff843007bf5343f9d19ca0228d26c2d8758c3');
 stage='database';await validateCA(env.PRODUCT_IMAGES_MIGRATION_SSL_CA_PATH);
 adapters=await createAdapters({databaseUrl:env.PRODUCT_IMAGES_MIGRATION_DATABASE_URL,secret:env.SUPABASE_SECRET_KEY,url:env.SUPABASE_URL||env.VITE_SUPABASE_URL,sslCaPath:env.PRODUCT_IMAGES_MIGRATION_SSL_CA_PATH,Client});
 if(client.connection.stream.authorized!==true)throw Error('TLS');
 const v=(await client.query("SELECT row_security_active('public.product_images'::regclass) AS images,row_security_active('storage.objects'::regclass) AS objects")).rows[0];if(v.images||v.objects)throw Error('RLS');
 const readAll=async()=>(await client.query('SELECT row_to_json(p) AS row FROM public.product_images p ORDER BY id')).rows.map(r=>r.row);
 const rows=await readAll();report.global=counts(rows);report.kit=counts(rows.filter(r=>r.product_id==='d7812509-2cd4-4480-be1c-632f7f91ca76'));report.massageador=counts(rows.filter(r=>r.product_id==='6df38c4c-1aad-4572-b466-e3bb4f3b2887'));
 const stamp=s=>s.replace(/(?:\.(\d+))?(?:Z|\+00:00)$/,(_,n='')=>`.${n.padEnd(6,'0')}Z`);
 report.metadata={};for(const k of ['id','product_id','is_primary','sort_order','created_at'])report.metadata[k]=rows.length===backup.length&&backup.every(b=>{const r=rows.find(r=>r.id===b.id);return !!r&&(k==='created_at'?stamp(b[k])===stamp(r[k]):b[k]===r[k]);});
 stage='storage';await adapters.storage.checkBucket();report.migrated_exists=0;report.migrated_hashes=0;report.broken_references=0;report.storage_unknown=0;report.objects=[];
 const base=env.SUPABASE_URL||env.VITE_SUPABASE_URL;
 for(const row of rows){
  const old=backup.find(b=>b.id===row.id),legacy=old?.storage_path.startsWith('data:image/');
  const stillBase64=row.storage_path.startsWith('data:');
  let path=stillBase64?`products/${row.product_id}/${row.id}.${decodeImage(old.storage_path).ext}`:row.storage_path;
  if(/^https?:/.test(path)){const u=new URL(path),prefix='/storage/v1/object/public/product-images/';if(u.origin!==new URL(base).origin||!u.pathname.startsWith(prefix)){report.storage_unknown++;continue;}path=decodeURIComponent(u.pathname.slice(prefix.length));}
  const n=(await client.query('SELECT count(*)::int AS n FROM storage.objects WHERE bucket_id=$1 AND name=$2',['product-images',path])).rows[0].n;
  if(n!==1){if(!stillBase64)report.broken_references++;continue;}
  try{
   const bytes=await adapters.storage.download(path);if(!bytes){report.broken_references++;continue;}
   const item={image_id:row.id,exists:true,bytes:bytes.length,sha256:sha256(bytes)};
   if(legacy){report.migrated_exists++;const expected=decodeImage(old.storage_path);item.hash_match=item.sha256===expected.hash&&bytes.length===expected.bytes.length;item.path_match=path===`products/${row.product_id}/${row.id}.${expected.ext}`;if(item.hash_match&&item.path_match)report.migrated_hashes++;}
   report.objects.push(item);
  }catch{report.storage_unknown++;}
 }
 const orphan='products/4599aaf5-a081-41f3-8b29-47fa7476c30a/80d98fab-2fcb-4e17-ac06-4207e36e75a2.png';
 report.known_orphan=(await client.query('SELECT count(*)::int AS n FROM storage.objects WHERE bucket_id=$1 AND name=$2',['product-images',orphan])).rows[0].n===1?'PRESENT':'ABSENT';
 report.snapshot_stable=JSON.stringify(rows)===JSON.stringify(await readAll());
 report.pass=report.global.total===13&&report.global.base64===0&&report.global.short_paths===13&&report.global.other===0&&report.kit.total===4&&report.kit.short_paths===4&&report.massageador.total===9&&report.massageador.short_paths===9&&Object.values(report.metadata).every(Boolean)&&report.migrated_exists===12&&report.migrated_hashes===12&&report.broken_references===0&&report.storage_unknown===0&&report.snapshot_stable;
 if(!report.pass)process.exitCode=1;
}catch{report.failed_stage=stage;process.exitCode=1;}
finally{await adapters?.close();globalThis.fetch=nativeFetch;console.log(JSON.stringify(report,null,2));}

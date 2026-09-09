import pg from 'pg';
import {mkdir,writeFile,readFile,open} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createAdapters} from './product-images-migration-adapters.mjs';
import {validateCA} from './product-images-preflight-guards.mjs';
import {decodeImage,sha256} from './product-images-dry-run.mjs';
const id='2f1f5db9-473f-491f-b75c-4984ff924555';
const hash='6e6e832e871277397c3e056adcd73098f2ef2cc13d342b2de67c6c2230f02e40';
const path=`categories/${id}/${hash}.jpg`;
const e=process.env;let client,adapters,journalFile,stage='authorization';
const result={category_executed:false,uploaded:false,updated:false};
class Client extends pg.Client{constructor(options){super(options);client=this;}}
const metadata=r=>Object.fromEntries(Object.entries(r).filter(([k])=>!['image_path','updated_at'].includes(k)).sort(([a],[b])=>a.localeCompare(b)));
try{
 if(JSON.stringify(process.argv.slice(2))!==JSON.stringify(['--execute','--confirm-category-migration','--category-id',id]))throw Error('Exclusive category authorization required');
 await validateCA(e.PRODUCT_IMAGES_MIGRATION_SSL_CA_PATH);
 stage='connection';adapters=await createAdapters({databaseUrl:e.PRODUCT_IMAGES_MIGRATION_DATABASE_URL,secret:e.SUPABASE_SECRET_KEY,url:e.SUPABASE_URL||e.VITE_SUPABASE_URL,sslCaPath:e.PRODUCT_IMAGES_MIGRATION_SSL_CA_PATH,Client});
 if(client.connection.stream.authorized!==true)throw Error('TLS');
 const visibility=(await client.query("SELECT row_security_active('public.categories'::regclass) AS categories,row_security_active('storage.objects'::regclass) AS objects")).rows[0];if(visibility.categories||visibility.objects)throw Error('Visibility');
 const read=async()=>(await client.query('SELECT row_to_json(c) AS row FROM public.categories c WHERE id=$1',[id])).rows;
 stage='preflight';const rows=await read();
 if(rows.length!==1)throw Error('Exactly one required');const before=rows[0].row;
 const count=(await client.query("SELECT count(*)::int AS total,count(*) FILTER (WHERE image_path LIKE 'data:image/%')::int AS base64 FROM public.categories")).rows[0];
 if(count.total!==1||count.base64!==1||before.name!=='Beleza'||before.slug!=='beleza'||!before.image_path.startsWith('data:image/'))throw Error('Candidate mismatch');
 const decoded=decodeImage(before.image_path);if(decoded.mime!=='image/jpeg'||decoded.bytes.length!==119676||decoded.hash!==hash)throw Error('Hash mismatch');
 await adapters.storage.checkBucket();
 const n=(await client.query('SELECT count(*)::int AS n FROM storage.objects WHERE bucket_id=$1 AND name=$2',['product-images',path])).rows[0].n;if(n>1)throw Error('Storage count');
 let remote=n===1?await adapters.storage.download(path):null;
 if(n===1&&(!remote||remote.length!==119676||sha256(remote)!==hash))throw Error('PATH_EXISTS_CONFLICT');
 result.path_before=n===0?'PATH_FREE':'PATH_EXISTS_IDENTICAL';
 stage='backup';const directory=resolve('.phase4-audit.local',new Date().toISOString().replace(/[:.]/g,'-')+'-category');await mkdir(directory,{recursive:true,mode:0o700});
 const bytes=Buffer.from(JSON.stringify(before)+'\n'),checksum=sha256(bytes);await writeFile(resolve(directory,'backup.jsonl'),bytes,{flag:'wx',mode:0o600});if(sha256(await readFile(resolve(directory,'backup.jsonl')))!==checksum)throw Error('Backup checksum');
 result.backup_directory=directory;result.backup_checksum=checksum;
 journalFile=await open(resolve(directory,'execution.jsonl'),'wx',0o600);const journal=async entry=>{await journalFile.write(JSON.stringify(entry)+'\n');await journalFile.sync();};
 await journal({event:'preflight_pass',category_id:id,sha256:hash,bytes:119676,backup_checksum:checksum});
 if(JSON.stringify((await read())[0]?.row)!==JSON.stringify(before))throw Error('Category changed');
 if(n===0){stage='upload';await journal({event:'upload_intent',path});await adapters.storage.upload(path,decoded.bytes,decoded.mime);result.uploaded=true;}
 stage='verify_storage';remote=await adapters.storage.download(path);if(!remote||remote.length!==119676||sha256(remote)!==hash)throw Error('Remote verification failed');
 result.remote_bytes=remote.length;result.local_sha256=decoded.hash;result.storage_sha256=sha256(remote);await journal({event:'object_verified',path,bytes:remote.length,sha256:sha256(remote)});
 stage='update';await client.query('BEGIN');
 try{
 const change=await client.query('UPDATE public.categories AS c SET image_path=$1 WHERE id=$2 AND image_path=$3 AND to_jsonb(c)=$4::jsonb RETURNING id',[path,id,before.image_path,JSON.stringify(before)]);
 if(change.rowCount!==1)throw Error('Optimistic update failed');
 const after=(await read())[0]?.row;
 if(!after||after.image_path!==path||JSON.stringify(metadata(after))!==JSON.stringify(metadata(before)))throw Error('Metadata changed');
 await client.query('COMMIT');result.updated=true;
 }catch{await client.query('ROLLBACK').catch(()=>{});throw Error('Update failed; reconcile before retry');}
 stage='post_read';const after=(await read())[0]?.row;result.metadata_preserved=!!after&&JSON.stringify(metadata(after))===JSON.stringify(metadata(before));result.new_image_path=after?.image_path;result.is_base64=after?.image_path?.startsWith('data:');
 result.after_counts=(await client.query("SELECT count(*)::int AS total,count(*) FILTER (WHERE image_path LIKE 'data:image/%')::int AS base64,count(*) FILTER (WHERE image_path IS NOT NULL AND image_path<>'' AND image_path NOT LIKE 'data:%' AND image_path NOT LIKE 'blob:%' AND length(image_path)<=2048)::int AS path_url FROM public.categories")).rows[0];
 stage='public_read';const base=e.SUPABASE_URL||e.VITE_SUPABASE_URL;
 const image=await fetch(base+'/storage/v1/object/public/product-images/'+path,{signal:AbortSignal.timeout(60000)});if(!image.ok)throw Error('Public image broken');const publicBytes=Buffer.from(await image.arrayBuffer());if(sha256(publicBytes)!==hash)throw Error('Public hash');
 const key=e.VITE_SUPABASE_PUBLISHABLE_KEY;const headers={apikey:key};if(!key.startsWith('sb_publishable_'))headers.Authorization='Bearer '+key;
 const category=await fetch(base+'/rest/v1/categories?select=id,slug,image_path,active&id=eq.'+id,{headers,signal:AbortSignal.timeout(30000)});if(!category.ok)throw Error('Public category failed');const visible=await category.json();
 result.public_category_visible=visible.length===1&&visible[0].image_path===path;result.broken_references=0;result.category_executed=true;result.updated_at_before=before.updated_at;result.updated_at_after=after.updated_at;
 result.pass=result.metadata_preserved&&result.public_category_visible&&result.new_image_path===path&&result.after_counts.total===1&&result.after_counts.base64===0&&result.after_counts.path_url===1;
 await journal({event:'final_validation',...result});if(!result.pass)throw Error('Validation failed');
}catch{result.failed_stage=stage;process.exitCode=1;}
finally{await adapters?.close();await journalFile?.close();console.log(JSON.stringify(result,null,2));}

import pg from 'pg';
import {loadEnv} from 'vite';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {loadApprovedSnapshot} from './product-images-snapshot.mjs';
import {decodeImage,sha256} from './product-images-dry-run.mjs';
import {createAdapters} from './product-images-migration-adapters.mjs';
import {validateCA,requireReadSQL,requireReadHTTP} from './product-images-preflight-guards.mjs';

const id='538746fe-20a0-4518-b3d1-72b088b2b141';
const productId='d7812509-2cd4-4480-be1c-632f7f91ca76';
const expectedHash='810fc0e368cb8d41024f68846f03ef6d733bd8d4dee8ba82e6b68d1d506e73bb';
const path=`products/${productId}/${id}.png`;
const root=resolve(fileURLToPath(new URL('..',import.meta.url)));
const env={...loadEnv('development',root,''),...process.env};
const status={database_connection:'NOT_TESTED',exactly_one_candidate:'NOT_TESTED',backup:'NOT_TESTED',metadata:'NOT_TESTED',storage:'NOT_TESTED',hash:'NOT_TESTED',canary_preflight_real:'FAIL',real_execution:false};
status.env_file_loaded=process.execArgv.includes('--env-file=.env');
status.database_url_present=!!env.PRODUCT_IMAGES_MIGRATION_DATABASE_URL;
status.ssl_ca_present=!!env.PRODUCT_IMAGES_MIGRATION_SSL_CA_PATH;
status.backend_credential_present=!!env.SUPABASE_SECRET_KEY;
status.database_tls='NOT_TESTED';
let stage='credentials',adapters,client;
class ReadOnlyClient extends pg.Client {
  constructor(options){super({...options,options:'-c timezone=UTC -c default_transaction_read_only=on'});client=this;}
  async connect(){try{return await super.connect();}catch(error){
    status.database_connection='FAIL';
    status.connection_error_code=/^[A-Z0-9_]+$/.test(error.code??'')?error.code:'UNCLASSIFIED';
    throw Error('Database connection failed');
  }}
  query(sql,params){requireReadSQL(sql);return super.query(sql,params);}
}
const nativeFetch=globalThis.fetch;
globalThis.fetch=(input,init={})=>{
  const method=init.method??(input instanceof Request?input.method:'GET');
  requireReadHTTP(method);
  return nativeFetch(input,init);
};
try{
  if(!env.PRODUCT_IMAGES_MIGRATION_DATABASE_URL||!env.SUPABASE_SECRET_KEY)throw Error('Missing credentials');
  stage='certificate';
  await validateCA(env.PRODUCT_IMAGES_MIGRATION_SSL_CA_PATH);
  status.ca_file='FOUND';status.pem='VALID';status.rejectUnauthorized=true;
  stage='backup';
  const {rows:backup,counts:expectedCounts}=await loadApprovedSnapshot(env.PRODUCT_IMAGES_MIGRATION_BACKUP_DIR,env.PRODUCT_IMAGES_MIGRATION_BACKUP_SHA256);
  const selected=backup.filter(r=>r.id===id);
  if(selected.length!==1)throw Error('Invalid backup candidate');
  status.backup_records=backup.length;
  status.backup='PASS';status.backup_checksum='PASS';
  stage='database_connection';
  adapters=await createAdapters({databaseUrl:env.PRODUCT_IMAGES_MIGRATION_DATABASE_URL,secret:env.SUPABASE_SECRET_KEY,url:env.SUPABASE_URL||env.VITE_SUPABASE_URL,sslCaPath:env.PRODUCT_IMAGES_MIGRATION_SSL_CA_PATH,Client:ReadOnlyClient});
  await client.query('SELECT 1');status.database_connection='PASS';
  stage='database_tls';
  if(client.connection.stream.authorized!==true)throw Error('TLS not verified');
  status.database_tls='PASS';
  stage='admin_counts';
  const security=await client.query("SELECT row_security_active('public.product_images'::regclass) AS images_rls, row_security_active('storage.objects'::regclass) AS storage_rls");
  if(security.rows[0].images_rls || security.rows[0].storage_rls)throw Error('Administrative visibility required');
  const counts=(await client.query("SELECT count(*)::int AS total, count(*) FILTER (WHERE storage_path LIKE 'data:image/%')::int AS base64, count(*) FILTER (WHERE storage_path IS NOT NULL AND length(storage_path) BETWEEN 1 AND 2048 AND storage_path !~* '^(data|blob):')::int AS short_paths FROM public.product_images")).rows[0];
  status.admin_db_total=counts.total;status.admin_db_base64=counts.base64;status.admin_db_short_paths=counts.short_paths;
  if(counts.total!==expectedCounts.total || counts.base64!==expectedCounts.base64 || counts.short_paths!==expectedCounts.shortPaths)throw Error('Administrative counts mismatch');
  stage='backup_matches_admin';
  const all=(await client.query('SELECT row_to_json(p) AS row FROM public.product_images p ORDER BY id')).rows.map(r=>r.row);
  const stamp=s=>s.replace(/(?:\.(\d+))?(?:Z|\+00:00)$/,(_,n='')=>`.${n.padEnd(6,'0')}Z`);
  for(const saved of backup){
    const live=all.find(r=>r.id===saved.id);
    if(!live || ['id','product_id','storage_path','is_primary','sort_order','created_at','updated_at'].some(k=>k.endsWith('_at')?stamp(saved[k])!==stamp(live[k]):saved[k]!==live[k]))throw Error('Backup differs from administrative source');
  }
  status.approved_backup_matches_admin='PASS';
  stage='exactly_one_candidate';
  const count=await client.query('SELECT count(*)::int AS count FROM public.product_images WHERE id=$1 AND product_id=$2',[id,productId]);
  if(count.rows[0].count!==1)throw Error('Candidate count mismatch');
  const current=await adapters.db.read(id);
  if(!current?.storage_path?.startsWith('data:image/')||current.is_primary!==false||current.sort_order!==1)throw Error('Candidate mismatch');
  status.exactly_one_candidate='PASS';
  stage='metadata';

  for(const key of ['id','product_id','storage_path','is_primary','sort_order','created_at','updated_at']){
    const same=key.endsWith('_at')?stamp(current[key])===stamp(selected[0][key]):current[key]===selected[0][key];
    if(!same)throw Error('Backup mismatch');
  }
  status.metadata='PASS';
  stage='hash';const decoded=decodeImage(current.storage_path);
  if(decoded.hash!==expectedHash||decoded.bytes.length!==1751688||decoded.mime!=='image/png'||decoded.bytes.length>5242880)throw Error('Hash/size mismatch');
  status.hash='PASS';
  stage='storage';await adapters.storage.checkBucket();
  // Authoritative exact-path lookup, with RLS proven inactive above.
  const objects=await client.query('SELECT count(*)::int AS count FROM storage.objects WHERE bucket_id=$1 AND name=$2',['product-images',path]);
  if(objects.rows[0].count>1)throw Error('Invalid object count');
  status.storage_verification_method='backend bucket GET + administrative exact storage.objects lookup (RLS inactive)';
  const existing=objects.rows[0].count===0?null:await adapters.storage.download(path);
  if(objects.rows[0].count===1 && existing===null)throw Error('Inconsistent Storage result');
  status.destination=existing===null?'PATH_FREE':'PATH_EXISTS_IDENTICAL';
  if(existing!==null&&(existing.length!==decoded.bytes.length||sha256(existing)!==expectedHash)){status.destination='PATH_EXISTS_CONFLICT';throw Error('Storage conflict');}
  status.path_conflict=false;
  status.storage='PASS';status.canary_still_base64=true;
  status.image_id=id;status.created_at=current.created_at;status.sha256=decoded.hash;status.bytes=decoded.bytes.length;
  status.dryRunPass=true;status.canary_preflight_real='PASS';
}catch{status.dryRunPass=false;if(stage==='database_connection'||stage==='database_tls')status.database_tls='FAIL';status.failed_stage=stage;process.exitCode=1;}
finally{await adapters?.close();globalThis.fetch=nativeFetch;console.log(JSON.stringify(status,null,2));}

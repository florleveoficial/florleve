import pg from 'pg';
import {readFile} from 'node:fs/promises';
import { createClient } from '@supabase/supabase-js';

export async function createAdapters({databaseUrl,secret,url,sslCaPath,Client=pg.Client,storageClientFactory=createClient}) {
  const connection=new URL(databaseUrl);
  if (!['postgres:','postgresql:'].includes(connection.protocol)) throw new Error('Invalid database URL');
  for (const option of ['sslmode','sslcert','sslkey','sslrootcert']) connection.searchParams.delete(option);
  const ca=sslCaPath ? await readFile(sslCaPath,'utf8') : undefined;
  const client=new Client({connectionString:connection.toString(),ssl:{rejectUnauthorized:true,...(ca?{ca}:{})},connectionTimeoutMillis:15000,statement_timeout:30000,options:'-c timezone=UTC'});
  const supabase=storageClientFactory(url,secret,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:async(input,init={})=>{
    const headers=new Headers(init.headers);
    if (secret.startsWith('sb_secret_') && headers.get('Authorization')===`Bearer ${secret}`) headers.delete('Authorization');
    return fetch(input,{...init,headers,signal:AbortSignal.timeout(60000)});
  }}});
  try { await client.connect(); } catch { await client.end().catch(()=>{}); throw new Error('Database connection failed'); }
  const read=async(id)=>{
    const result=await client.query('SELECT row_to_json(p) AS row FROM public.product_images p WHERE id=$1',[id]);
    return result.rows[0]?.row ?? null;
  };
  return {
    close:()=>client.end(),
    db:{
      listIds:async()=> (await client.query('SELECT id FROM public.product_images ORDER BY id')).rows.map(r=>r.id),
      read,
      replace:async(before,path,validate)=>{
        await client.query('BEGIN');
        try {
          const result=await client.query(`UPDATE public.product_images SET storage_path=$1
            WHERE id=$2 AND storage_path=$3 AND product_id=$4 AND is_primary=$5
            AND sort_order=$6 AND created_at=$7::timestamptz AND updated_at=$8::timestamptz
            RETURNING id`,[path,before.id,before.storage_path,before.product_id,before.is_primary,before.sort_order,before.created_at,before.updated_at]);
          if (result.rowCount!==1) throw new Error('Optimistic update failed');
          validate(await read(before.id));
          await client.query('COMMIT');
        } catch {
          await client.query('ROLLBACK').catch(()=>{});
          throw new Error('Update failed; reconcile database before retry');
        }
      },
    },
    storage:{
      checkBucket:async()=>{
        const {data,error}=await supabase.storage.getBucket('product-images');
        if(error || !data || !data.public || (data.file_size_limit!=null && data.file_size_limit<5242880)) throw new Error('Bucket preflight failed');
        if(data.allowed_mime_types && !['image/png','image/jpeg','image/webp','image/gif'].every(m=>data.allowed_mime_types.includes(m))) throw new Error('Bucket MIME preflight failed');
      },
      download:async(path)=>{
        const {data,error}=await supabase.storage.from('product-images').download(path);
        if(error){
          if (String(error.statusCode ?? error.status)==='404' && /^(Object not found|The resource was not found)$/i.test(error.message)) return null;
          throw new Error('Object read failed');
        }
        return Buffer.from(await data.arrayBuffer());
      },
      upload:async(path,bytes,mime)=>{
        const {error}=await supabase.storage.from('product-images').upload(path,bytes,{contentType:mime,upsert:false});
        if(error)throw new Error('Object upload failed');
      },
    },
  };
}

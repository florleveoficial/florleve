import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createAdapters} from '../product-images-migration-adapters.mjs';
import {runRealExecutor} from '../product-images-executor.mjs';

test('Storage HTTP 400 Object not found is an error, never absence',async()=>{
 class Client {async connect(){} async end(){}}
 const a=await createAdapters({databaseUrl:'postgresql://fake:fake@invalid/db',secret:'fake',url:'https://fake.invalid',Client,
 storageClientFactory:()=>({storage:{from:()=>({download:async()=>({error:{statusCode:400,message:'Object not found'}})})}})});
 await assert.rejects(a.storage.download('products/fake.png'),/Object read failed/);
 await a.close();
});

test('PostgreSQL requires certificate validation even with URL sslmode',async()=>{
 let options;
 class Client {constructor(value){options=value;} async connect(){} async end(){}}
 const a=await createAdapters({databaseUrl:'postgresql://fake:fake@invalid/db?sslmode=no-verify',secret:'fake',url:'https://fake.invalid',Client,storageClientFactory:()=>({storage:{}})});
 assert.equal(options.ssl.rejectUnauthorized,true);
 assert.equal(new URL(options.connectionString).searchParams.has('sslmode'),false);
 await a.close();
});

function setup({count=1,failCommit=false}={}) {
 const queries=[];
 class Client {
   async connect(){} async end(){}
   async query(sql,params) {
     queries.push({sql,params});
     if(sql.startsWith('UPDATE'))return {rowCount:count};
     if(sql.startsWith('SELECT row_to_json'))return {rows:[{row:{id:'id',storage_path:'new'}}]};
     if(sql==='COMMIT' && failCommit)throw Error('simulated lost response');
     return {rows:[]};
   }
 }
 return {queries,create:()=>createAdapters({databaseUrl:'postgresql://fake:fake@invalid/db',secret:'fake',url:'https://fake.invalid',Client,storageClientFactory:()=>({storage:{}})})};
}
test('SQL adapter uses exact optimistic old path; SET only storage_path',async()=>{
 const f=setup();const a=await f.create();const before={id:'id',storage_path:'original-base64',product_id:'p',is_primary:true,sort_order:3,created_at:'created',updated_at:'updated'};
 await a.db.replace(before,'new',row=>assert.equal(row.storage_path,'new'));
 const update=f.queries.find(q=>q.sql.startsWith('UPDATE'));
 assert.match(update.sql,/SET storage_path=\$1\s+WHERE/);assert.match(update.sql,/storage_path=\$3/);
 assert.deepEqual(update.params,['new','id','original-base64','p',true,3,'created','updated']);
 assert.deepEqual(f.queries.map(q=>q.sql.split(' ')[0]),['BEGIN','UPDATE','SELECT','COMMIT']);
 await a.close();
});
test('zero updated rows rolls back and stops',async()=>{
 const f=setup({count:0});const a=await f.create();await assert.rejects(a.db.replace({},'new',()=>{}));
 assert.equal(f.queries.at(-1).sql,'ROLLBACK');assert.ok(!f.queries.some(q=>q.sql==='COMMIT'));await a.close();
});
test('post-update validation failure rolls back before commit',async()=>{
 const f=setup();const a=await f.create();await assert.rejects(a.db.replace({},'new',()=>{throw Error('invariant');}));
 assert.equal(f.queries.at(-1).sql,'ROLLBACK');assert.ok(!f.queries.some(q=>q.sql==='COMMIT'));await a.close();
});
test('lost commit response is not silently treated as success',async()=>{
 const f=setup({failCommit:true});const a=await f.create();await assert.rejects(a.db.replace({},'new',()=>{}),/reconcile/);await a.close();
});
test('missing administrative credentials abort before creating adapters',async()=>{
 await assert.rejects(runRealExecutor({}),/credentials/);
});

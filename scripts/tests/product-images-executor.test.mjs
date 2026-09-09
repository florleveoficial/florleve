import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {executeMigration,parseMode,loadBackup,getImageId} from '../product-images-executor.mjs';
import {decodeImage,sha256,runDryRun} from '../product-images-dry-run.mjs';

const data='data:image/png;base64,iVBORw0KGgo=';
const row=(i=1)=>({id:`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`,product_id:'10000000-0000-4000-8000-000000000000',storage_path:data,is_primary:true,sort_order:i,created_at:'2026-09-01T00:00:00+00:00',updated_at:'2026-09-01T00:00:00+00:00'});
const path=r=>`products/${r.product_id}/${r.id}.png`;
function fake(rows=[row()]) {
 const state=new Map(rows.map(r=>[r.id,structuredClone(r)])), objects=new Map(), events=[], journal=[];
 const options={failUpdate:false,corruptDownload:false,failUpload:false};
 const storage={checkBucket:async()=>{},download:async p=>{events.push('download');return objects.has(p)?(options.corruptDownload?Buffer.from('wrong'):objects.get(p)):null;},upload:async(p,b)=>{events.push('upload');if(options.failUpload)throw Error('fake');assert.ok(!objects.has(p));objects.set(p,b);}};
 const db={listIds:async()=>[...state.keys()],read:async id=>structuredClone(state.get(id)),replace:async(before,p,validate)=>{events.push('update');if(options.failUpdate)throw Error('fake');assert.equal(state.get(before.id).storage_path,before.storage_path);const after={...before,storage_path:p,updated_at:'2026-09-09T00:00:00+00:00'};validate(after);state.set(before.id,after);}};
 return {state,objects,events,options,journal,run:()=>executeMigration({db,storage,backup:rows,journal:async e=>journal.push(e)}),db,storage};
}
test('default dry-run and explicit double confirmation parser',()=>{
 assert.equal(parseMode([]),'dry-run');assert.equal(parseMode(['--dry-run']),'dry-run');
 assert.throws(()=>parseMode(['--execute']),/Real migration not authorized/);
 assert.throws(()=>parseMode(['--confirm-product-images-migration']),/Real migration not authorized/);
 assert.equal(parseMode(['--execute','--confirm-product-images-migration']),'execute');
 assert.throws(()=>parseMode(['--execute','--confirm-product-images-migration','--dry-run']));
});
test('dry-run issues only reads with fake transport',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'image-audit-'));const calls=[];
 try {await runDryRun({root:dir,env:{VITE_SUPABASE_URL:'https://fake.invalid',VITE_SUPABASE_PUBLISHABLE_KEY:'fake'},fetchImpl:async(_,init)=>{calls.push(init.method??'GET');return new Response('[]',{headers:{'Content-Type':'application/json'}});}});assert.ok(calls.length);assert.ok(calls.every(m=>m==='GET'));}
 finally{assert.equal(process.exitCode,1);process.exitCode=0;await rm(dir,{recursive:true,force:true});}
});
test('A upload then remote verify then update; preserves metadata',async()=>{
 const f=fake();const r=await f.run();assert.equal(r.ok,true);assert.equal(r.counters.updated,1);
 const u=f.events.indexOf('upload'),w=f.events.indexOf('update');assert.ok(u<w);assert.ok(f.events.slice(u+1,w).includes('download'));
 for(const k of ['id','product_id','is_primary','sort_order','created_at'])assert.equal(f.state.get(row().id)[k],row()[k]);
});
test('B existing identical object reused without upload',async()=>{
 const f=fake();f.objects.set(path(row()),decodeImage(data).bytes);const r=await f.run();assert.equal(r.ok,true);assert.equal(r.counters.reused_existing,1);assert.ok(!f.events.includes('upload'));
});
test('C short path skipped',async()=>{const f=fake([{...row(),storage_path:'products/existing.png'}]);const r=await f.run();assert.equal(r.ok,true);assert.equal(r.counters.skipped,1);assert.ok(!f.events.includes('update'));});
test('D conflict in later item blocks ALL uploads in preflight',async()=>{const f=fake([row(1),row(2)]);f.objects.set(path(row(2)),Buffer.from('different'));const r=await f.run();assert.equal(r.ok,false);assert.equal(r.counters.conflicts,1);assert.ok(!f.events.includes('upload'));});
test('E failed update leaves base64; retry reuses orphan',async()=>{
 const f=fake();f.options.failUpdate=true;const first=await f.run();assert.equal(first.ok,false);assert.equal(first.counters.orphan_objects_detected,1);assert.equal(f.state.get(row().id).storage_path,data);
 f.options.failUpdate=false;const second=await f.run();assert.equal(second.ok,true);assert.equal(second.counters.uploaded,0);assert.equal(second.counters.reused_existing,1);assert.equal(f.objects.size,1);
});
test('partial migration retry skips completed rows',async()=>{
 const f=fake([row(1),row(2)]);const replace=f.db.replace;f.db.replace=async(...args)=>{if(args[0].id===row(2).id)throw Error('fake');return replace(...args);};
 assert.equal((await f.run()).ok,false);f.db.replace=replace;const r=await f.run();assert.equal(r.ok,true);assert.equal(r.counters.skipped,1);assert.equal(r.counters.reused_existing,1);assert.equal(f.objects.size,2);
 const again=await f.run();assert.equal(again.counters.updated,0);assert.equal(again.counters.skipped,2);
});
test('stop on first upload failure never touches following image',async()=>{const f=fake([row(1),row(2)]);f.options.failUpload=true;const r=await f.run();assert.equal(r.ok,false);assert.equal(r.failure.image_id,row(1).id);assert.equal(f.events.filter(e=>e==='upload').length,1);assert.ok(!f.events.includes('update'));});
test('post-upload corruption blocks update',async()=>{const f=fake();f.options.corruptDownload=true;const r=await f.run();assert.equal(r.ok,false);assert.equal(r.failure.stage,'verify_object');assert.ok(!f.events.includes('update'));});
test('invalid base64 in later row blocks preflight before upload',async()=>{const f=fake([row(1),{...row(2),storage_path:'data:image/png;base64,@@@@'}]);assert.equal((await f.run()).ok,false);assert.ok(!f.events.includes('upload'));});
test('oversized image blocks preflight',async()=>{const b=Buffer.alloc(5242881);Buffer.from('89504e470d0a1a0a','hex').copy(b);const f=fake([{...row(),storage_path:'data:image/png;base64,'+b.toString('base64')}]);assert.equal((await f.run()).ok,false);assert.ok(!f.events.includes('upload'));});
test('concurrent edit after preflight stops before upload',async()=>{const f=fake();const read=f.db.read;let n=0;f.db.read=async id=>{const r=await read(id);if(++n>1)r.sort_order++;return r;};assert.equal((await f.run()).ok,false);assert.ok(!f.events.includes('upload'));});
test('backup checksum, count and required fields enforced',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'image-backup-'));
 try {const bytes=JSON.stringify(row())+'\n';const report={backupComplete:true,snapshotStable:true,dryRunPass:true,bucket:'product-images',total:1,base64:1,backupSha256:sha256(bytes)};
 await writeFile(join(dir,'backup.jsonl'),bytes);await writeFile(join(dir,'report.json'),JSON.stringify(report));assert.equal((await loadBackup(dir)).length,1);
 await writeFile(join(dir,'backup.jsonl'),bytes+' ');await assert.rejects(loadBackup(dir));
 await writeFile(join(dir,'backup.jsonl'),bytes);await writeFile(join(dir,'report.json'),JSON.stringify({...report,total:2}));await assert.rejects(loadBackup(dir));
 }finally{await rm(dir,{recursive:true,force:true});}
});

test('image-id parser requires one valid UUID',()=>{
 assert.equal(getImageId(['--image-id',row().id]),row().id);
 assert.equal(parseMode(['--dry-run','--image-id',row().id]),'dry-run');
 assert.throws(()=>getImageId(['--image-id']));
 assert.throws(()=>getImageId(['--image-id','bad']));
 assert.throws(()=>getImageId(['--image-id',row().id,'--image-id',row(2).id]));
});
test('canary never lists or reads or writes other records',async()=>{
 const rows=[row(1),row(2)];const f=fake(rows);f.db.listIds=async()=>{throw Error('must not list');};
 const read=f.db.read;f.db.read=async id=>{assert.equal(id,row(2).id);return read(id);};
 const r=await executeMigration({db:f.db,storage:f.storage,backup:rows,journal:async()=>{},onlyImageId:row(2).id});
 assert.equal(r.ok,true);assert.equal(r.counters.total_scanned,1);assert.equal(r.counters.updated,1);
 assert.equal(f.state.get(row(1).id).storage_path,data);
});
test('canary aborts for zero, duplicate or already-short candidate',async()=>{
 for(const rows of [[],[row(),row()],[{...row(),storage_path:'products/old.png'}]]){
 const f=fake(rows);const r=await executeMigration({db:f.db,storage:f.storage,backup:rows,journal:async()=>{},onlyImageId:row().id});assert.equal(r.ok,false);assert.ok(!f.events.includes('upload'));assert.ok(!f.events.includes('update'));
 }
});

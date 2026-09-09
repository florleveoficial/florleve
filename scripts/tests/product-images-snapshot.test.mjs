import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadApprovedSnapshot} from '../product-images-snapshot.mjs';
import {sha256} from '../product-images-dry-run.mjs';
test('snapshot requires approved checksum, accepts variable counts, rejects tampering',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'snapshot-test-'));
 try{
 const row={id:'id',product_id:'p',storage_path:'products/p/image.png',is_primary:false,sort_order:1,created_at:'2026-01-01',updated_at:'2026-01-01'};
 const bytes=JSON.stringify(row)+'\n',hash=sha256(bytes);
 await writeFile(join(dir,'backup.jsonl'),bytes);
 await writeFile(join(dir,'report.json'),JSON.stringify({bucket:'product-images',backupComplete:true,snapshotStable:true,backupSha256:hash,total:1,base64:0,shortPaths:1}));
 await assert.rejects(loadApprovedSnapshot(dir));
 assert.equal((await loadApprovedSnapshot(dir,hash)).counts.total,1);
 await writeFile(join(dir,'backup.jsonl'),bytes+'\n');
 await assert.rejects(loadApprovedSnapshot(dir,hash));
 }finally{await rm(dir,{recursive:true,force:true});}
});

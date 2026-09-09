import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateCA,requireReadSQL,requireReadHTTP} from '../product-images-preflight-guards.mjs';
import {mkdtemp,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

test('preflight aborts without CA',async()=>{await assert.rejects(validateCA(),/CA required/);});
test('preflight aborts with invalid certificate',async()=>{
  const dir=await mkdtemp(join(tmpdir(),'ca-test-'));
  try{const path=join(dir,'invalid.crt');await writeFile(path,'-----BEGIN CERTIFICATE-----\ninvalid\n-----END CERTIFICATE-----');await assert.rejects(validateCA(path));}
  finally{await rm(dir,{recursive:true,force:true});}
});
test('preflight blocks SQL writes and HTTP mutations',()=>{
  for(const sql of ['UPDATE product_images SET x=1','DELETE FROM product_images','INSERT INTO product_images VALUES (1)','BEGIN'])assert.throws(()=>requireReadSQL(sql));
  for(const method of ['POST','PUT','PATCH','DELETE'])assert.throws(()=>requireReadHTTP(method));
  requireReadSQL('SELECT 1');requireReadHTTP('GET');requireReadHTTP('HEAD');
});

import {test} from 'node:test';import assert from 'node:assert/strict';import {createServer} from 'vite';
test('description uploads, order, guards, failure and PDP resolution',async()=>{
 const native=fetch,calls=[];let failAt=0,uploads=0;
 globalThis.fetch=async(input,init={})=>{const u=new URL(typeof input==='string'?input:input.url);calls.push({path:u.pathname,body:init.body});if(u.pathname.startsWith('/storage/')){uploads++;return new Response(JSON.stringify(uploads===failAt?{message:'denied'}:{Key:'ok'}),{status:uploads===failAt?403:200,headers:{'Content-Type':'application/json'}});}const body=JSON.parse(init.body);assert.ok((body.description_images??[]).every(p=>! /^(data|blob):/i.test(p)));return new Response(JSON.stringify({id:'test',...body}),{headers:{'Content-Type':'application/json'}});};
 const s=await createServer({configFile:false,envDir:false,define:{'import.meta.env.VITE_SUPABASE_URL':JSON.stringify('https://fake.supabase.co'),'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':JSON.stringify('fake')},server:{middlewareMode:true},appType:'custom'});
 try{const h=await s.ssrLoadModule('/packages/shared/src/lib/description-images.ts'),db=await s.ssrLoadModule('/packages/shared/src/lib/catalog-db.ts');
 const data=i=>'data:image/png;base64,'+Buffer.from([137,80,78,71,13,10,26,10,i]).toString('base64');
 assert.equal(db.resolveProductImageUrl(data(0)),data(0));
 for(const bad of [data(0),'blob:test']){const n=calls.length;await assert.rejects(db.updateProduct('test',{description_images:[bad]}));assert.equal(calls.length,n);}
 const one=await h.prepareDescriptionImages([data(0)],'test');assert.equal(one.length,1);
 const four=await h.prepareDescriptionImages([data(1),data(2),data(3),data(4)],'test');assert.equal(four.length,4);assert.equal(new Set(four).size,4);await db.updateProduct('test',{description_images:four});assert.deepEqual(JSON.parse(calls.at(-1).body).description_images,four);
 assert.match(db.resolveProductImageUrl(four[0]),/\/storage\/v1\/object\/public\/product-images\/descriptions\//);
 const n=uploads;assert.deepEqual(await h.prepareDescriptionImages(four,'test'),four);assert.equal(uploads,n);
 const removed=await h.prepareDescriptionImages([four[3],four[1]],'test');assert.deepEqual(removed,[four[3],four[1]]);
 await db.updateProduct('test',{description_images:removed});await db.updateProduct('test',{description_images:await h.prepareDescriptionImages([])});
 failAt=uploads+2;const start=calls.length;await assert.rejects((async()=>{const paths=await h.prepareDescriptionImages([data(5),data(6)],'test');await db.updateProduct('test',{description_images:paths});})());assert.ok(calls.slice(start).every(c=>c.path.startsWith('/storage/')));
 assert.throws(()=>h.assertDescriptionImagePaths([...four,four[0]]));
 }finally{await s.close();globalThis.fetch=native;}
});

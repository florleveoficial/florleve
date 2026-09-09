import {test} from 'node:test';import assert from 'node:assert/strict';import {createServer} from 'vite';
test('category preview, guarded persistence, upload errors, and legacy edits',async()=>{
 const native=globalThis.fetch,requests=[];let fail=false;
 globalThis.fetch=async(input,init={})=>{const url=new URL(typeof input==='string'?input:input.url);requests.push({path:url.pathname,method:init.method,body:init.body});if(url.pathname.startsWith('/storage/'))return new Response(JSON.stringify(fail?{message:'denied'}:{Key:'ok'}),{status:fail?403:200,headers:{'Content-Type':'application/json'}});const body=JSON.parse(init.body);assert.ok(!/^(data|blob):/.test(body.image_path??''));return new Response(JSON.stringify({id:'category',...body}),{headers:{'Content-Type':'application/json'}});};
 const server=await createServer({configFile:false,envDir:false,define:{'import.meta.env.VITE_SUPABASE_URL':JSON.stringify('https://fake.supabase.co'),'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':JSON.stringify('fake')},server:{middlewareMode:true},appType:'custom'});
 try{
 const helper=await server.ssrLoadModule('/packages/shared/src/lib/category-images.ts'),db=await server.ssrLoadModule('/packages/shared/src/lib/catalog-db.ts');const preview='data:image/png;base64,iVBORw0KGgo=';
 assert.equal(db.resolveProductImageUrl(preview),preview);
 for(const bad of [preview,'blob:test']){await assert.rejects(db.createProductCategory({name:'test',slug:'test',image_path:bad}));await assert.rejects(db.updateProductCategory('id',{image_path:bad}));}
 assert.equal(requests.length,0);
 const path=await helper.prepareCategoryImage(preview);assert.match(path,/^categories\/.+\.png$/);
 await db.createProductCategory({name:'test',slug:'test',image_path:path});
 fail=true;const before=requests.length;await assert.rejects(helper.prepareCategoryImage(preview));assert.equal(requests.length,before+1);assert.ok(requests.at(-1).path.startsWith('/storage/'));
 assert.equal(await helper.prepareCategoryImage(preview,preview),undefined);
 await db.updateProductCategory('id',{name:'changed'});assert.equal(JSON.parse(requests.at(-1).body).image_path,undefined);
 await db.createProductCategory({name:'empty',slug:'empty',image_path:await helper.prepareCategoryImage('')});assert.equal(JSON.parse(requests.at(-1).body).image_path,null);
 }finally{await server.close();globalThis.fetch=native;}
});

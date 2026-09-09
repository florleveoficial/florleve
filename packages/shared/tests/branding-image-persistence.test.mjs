import {test} from 'node:test';import assert from 'node:assert/strict';import {createServer} from 'vite';
test('branding logo/favicon guards, previews, uploads and empty/existing values',async()=>{
 const native=globalThis.fetch;const calls=[];let fail=false;
 globalThis.fetch=async(input,init={})=>{const url=new URL(typeof input==='string'?input:input.url);calls.push({path:url.pathname,body:init.body});if(url.pathname.startsWith('/storage/'))return new Response(JSON.stringify(fail?{message:'denied'}:{Key:'ok'}),{status:fail?403:200,headers:{'Content-Type':'application/json'}});const body=JSON.parse(init.body);for(const kind of ['logo','favicon'])assert.ok(!/^(data|blob):/i.test(body[kind]??''));return new Response('{}',{headers:{'Content-Type':'application/json'}});};
 const server=await createServer({configFile:false,envDir:false,define:{'import.meta.env.VITE_SUPABASE_URL':JSON.stringify('https://fake.supabase.co'),'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':JSON.stringify('fake')},server:{middlewareMode:true},appType:'custom'});
 try{
 const settings=await server.ssrLoadModule('/packages/shared/src/lib/settings-db.ts'),branding=await server.ssrLoadModule('/packages/shared/src/lib/site-branding.ts'),catalog=await server.ssrLoadModule('/packages/shared/src/lib/catalog-db.ts'),upload=await server.ssrLoadModule('/apps/admin/src/lib/branding-upload.ts');
 const input={logo:'',favicon:'',storeName:'test',whatsapp:'',email:'',instagram:'',tiktok:'',facebook:'',aboutText:'',paymentFeeCreditOneTime:0,paymentFeeCreditInstallments:0,paymentFeeDebit:0};
 const data='data:image/png;base64,iVBORw0KGgo=';assert.equal(branding.resolveFaviconUrl(data),data);assert.equal(catalog.resolveProductImageUrl(data),data);
 for(const kind of ['logo','favicon']){
 for(const bad of [data,'blob:test','javascript:alert(1)','http://unsafe.test/image.png']){const n=calls.length;await assert.rejects(settings.saveStoreSettings({...input,[kind]:bad}));assert.equal(calls.length,n);}
 fail=false;const file=new File([Uint8Array.from([137,80,78,71,13,10,26,10])],'image.png',{type:'image/png'});const url=await upload.uploadBrandingFile(file,kind);assert.match(url,/\/branding\//);await settings.saveStoreSettings({...input,[kind]:url});
 const n=calls.length;fail=true;await assert.rejects((async()=>{const path=await upload.uploadBrandingFile(file,kind);await settings.saveStoreSettings({...input,[kind]:path});})());assert.equal(calls.length,n+1);assert.ok(calls.at(-1).path.startsWith('/storage/'));
 }
 await settings.saveStoreSettings(input);assert.equal(JSON.parse(calls.at(-1).body).logo,null);
 await settings.saveStoreSettings({...input,logo:'https://fake.supabase.co/storage/v1/object/public/branding/existing.png',favicon:'/favicon.ico'});
 assert.equal(JSON.parse(calls.at(-1).body).favicon,'/favicon.ico');
 }finally{await server.close();globalThis.fetch=native;}
});

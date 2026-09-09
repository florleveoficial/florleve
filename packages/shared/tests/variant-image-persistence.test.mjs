import {test} from 'node:test';import assert from 'node:assert/strict';import {createServer} from 'vite';
test('variant image guards, gallery reuse, upload failure, optional images and Store',async()=>{
 const native=fetch,calls=[];let fail=false;
 globalThis.fetch=async(input,init={})=>{const u=new URL(typeof input==='string'?input:input.url),method=init.method??'GET';calls.push({path:u.pathname,method,body:init.body});if(u.pathname.startsWith('/storage/'))return new Response(JSON.stringify(fail?{message:'denied'}:{Key:'ok'}),{status:fail?403:200,headers:{'Content-Type':'application/json'}});if(method==='GET')return new Response('[]',{headers:{'Content-Type':'application/json'}});return new Response('{}',{headers:{'Content-Type':'application/json'}});};
 const s=await createServer({configFile:false,envDir:false,define:{'import.meta.env.VITE_SUPABASE_URL':JSON.stringify('https://fake.supabase.co'),'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY':JSON.stringify('fake')},server:{middlewareMode:true},appType:'custom'});
 try{const h=await s.ssrLoadModule('/packages/shared/src/lib/variant-images.ts'),db=await s.ssrLoadModule('/packages/shared/src/lib/product-variants-db.ts'),catalog=await s.ssrLoadModule('/packages/shared/src/lib/catalog-db.ts');const data='data:image/png;base64,iVBORw0KGgo=',options=[{name:'Cor',position:0,values:['azul']}],variant={imageUrl:'',title:'azul',optionValues:['azul'],sku:'a',price:1,compareAtPrice:null,stock:1};
 assert.equal(catalog.resolveProductImageUrl(data),data);
 for(const bad of [data,'blob:test']){const n=calls.length;await assert.rejects(db.saveProductVariants('product',options,[variant,{...variant,imageUrl:bad}]));assert.equal(calls.length,n);}
 const url='https://fake.supabase.co/storage/v1/object/public/product-images/products/p/a.png';const existing=await h.prepareVariantImages([{...variant,imageUrl:url}],'product');assert.equal(existing[0].imageUrl,'products/p/a.png');assert.equal(calls.length,0);assert.match(catalog.resolveProductImageUrl(existing[0].imageUrl),/\/product-images\/products\/p\/a.png$/);
 await db.saveProductVariants('product',options,existing);assert.equal(JSON.parse(calls.find(c=>c.method==='POST').body).image_url,'products/p/a.png');
 const uploaded=await h.prepareVariantImages([{...variant,imageUrl:data}],'product');assert.match(uploaded[0].imageUrl,/^variants\//);await db.saveProductVariants('product',options,uploaded);
 assert.deepEqual(await h.prepareVariantImages(uploaded,'product'),uploaded);
 fail=true;const n=calls.length;await assert.rejects((async()=>{const v=await h.prepareVariantImages([{...variant,imageUrl:data}],'different');await db.saveProductVariants('different',options,v);})());assert.equal(calls.length,n+1);
 await db.saveProductVariants('product',options,await h.prepareVariantImages([variant],'product'));assert.equal(JSON.parse(calls.filter(c=>c.method==='POST').at(-1).body).image_url,null);
 }finally{await s.close();globalThis.fetch=native;}
});

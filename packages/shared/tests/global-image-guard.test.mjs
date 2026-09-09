import {test,after} from 'node:test';import assert from 'node:assert/strict';import {createServer} from 'vite';
const server=await createServer({configFile:false,envDir:false,server:{middlewareMode:true},appType:'custom'});
const shared=await server.ssrLoadModule('/packages/shared/src/lib/utils.ts');const legacy=await server.ssrLoadModule('/src/lib/utils.ts');
after(()=>server.close());
for(const value of ['products/abc/file.png','categories/abc/file.jpg','descriptions/abc/file.webp','variants/abc/file.png','banners/abc/file.jpg','https://example.com/image.png','/favicon.ico'])test('accept '+value,()=>{for(const m of [shared,legacy])assert.equal(m.assertPersistableImageUrl(value),value);});
for(const value of ['data:image/png;base64,...','data:image/jpeg;base64,...','blob:http://localhost/a','javascript:alert(1)','file:///image.png','data:text/plain,a','',null,undefined,'http://example.com/a.png','//evil.test/a','../a.png','a/../b','https://user:pass@example.com/a','https://','a\\b','DATA:image/png;base64,a'])test('reject '+String(value),()=>{for(const m of [shared,legacy])assert.throws(()=>m.assertPersistableImageUrl(value));});

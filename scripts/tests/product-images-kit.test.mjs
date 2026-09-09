import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectKit,product} from '../product-images-kit-batch.mjs';
const canary='538746fe-20a0-4518-b3d1-72b088b2b141';
const rows=()=>Array.from({length:13},(_,i)=>({id:i===0?canary:`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`,product_id:i<4?product:'other',storage_path:i===0?`products/${product}/${canary}.png`:i===12?'products/other/file.png':'data:image/png;base64,iVBORw0KGgo=',is_primary:i===1,sort_order:i}));
test('Kit selects exactly three base64 rows and skips canary and other products',()=>{
 const selected=selectKit(rows());assert.equal(selected.length,3);assert.ok(selected.every(c=>c.row.product_id===product&&c.row.id!==canary));
});
test('Kit aborts if counts or migrated canary differ',()=>{
 assert.throws(()=>selectKit(rows().slice(1)));
 const changed=rows();changed[0].storage_path='data:image/png;base64,iVBORw0KGgo=';assert.throws(()=>selectKit(changed));
 const moved=rows();moved[1].product_id='other';assert.throws(()=>selectKit(moved));
});

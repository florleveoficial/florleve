import {test} from 'node:test';
import assert from 'node:assert/strict';
import {selectMassageador,product} from '../product-images-massageador-batch.mjs';
const rows=()=>Array.from({length:13},(_,i)=>({id:`00000000-0000-4000-8000-${String(i).padStart(12,'0')}`,product_id:i<9?product:'other',storage_path:i<8?'data:image/png;base64,iVBORw0KGgo=':`products/other/${i}.png`,is_primary:i===0,sort_order:i}));
test('Massageador selects only eight base64 images, skipping short path and other products',()=>{
 const selected=selectMassageador(rows());assert.equal(selected.length,8);assert.ok(selected.every(c=>c.row.product_id===product&&c.path.startsWith(`products/${product}/`)));
});
test('Massageador aborts for every candidate count other than eight',()=>{
 for(let n=0;n<=9;n++){if(n===8)continue;const data=rows();for(let i=0;i<9;i++)data[i].storage_path=i<n?'data:image/png;base64,iVBORw0KGgo=':`products/other/${i}.png`;assert.throws(()=>selectMassageador(data));}
 const moved=rows();moved[0].product_id='other';assert.throws(()=>selectMassageador(moved));
});

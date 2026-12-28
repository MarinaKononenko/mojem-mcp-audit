import assert from 'node:assert/strict';
let id=0;
async function rpc(method,params={}) {
  const r=await fetch('http://127.0.0.1:3430/api/mcp',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:++id,method,params})});
  assert.equal(r.status,200);
  const data=await r.json();
  assert.equal(data.id,id);
  assert(!data.error);
  return data.result;
}
async function call(name,args,fail=false){
  const result=await rpc('tools/call',{name:'mojem_'+name,arguments:args});
  assert.equal(result.isError,fail,JSON.stringify(result.structuredContent));
  return result.structuredContent;
}
assert.equal((await rpc('initialize',{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'demo',version:'1'}})).protocolVersion,'2025-06-18');
const tools=(await rpc('tools/list')).tools;
assert.equal(tools.length,9);
const [p]=await call('products_search',{query:'силиконовые браслеты'});
assert.equal(p.id,'0001');
assert.deepEqual(await call('products_search',{query:'xyzxyz'}),[]);
const item={product_id:p.id};
assert((await call('product_details',item)).name.includes('браслеты'));
assert.equal((await call('product_colors',{...item,quantity:500})).colors.length,1);
assert((await call('product_color_image',{...item,color:'Синий'})).imageUrl.endsWith('/0.png'));
const quote=(quantity,option_ids=[])=>call('quote_calculate',{...item,quantity,option_ids});
assert.equal((await quote(99)).meetsMinimum,false);
assert.equal((await quote(500,['print'])).total,55000);
assert.equal((await quote(500,['two'])).total,60000);
assert.match((await call('order_request_create',{},true)).error,/отключена/);
const compare=references=>call('compare_models',{references,quantity:100});
assert.equal((await compare(['0001','0423'])).models.length,2);
assert((await compare(['0001','0001'])).error);
const sets=(budget,per_person)=>call('gift_sets',{quantity:100,budget,per_person});
const a=await sets(300,true);
assert(a.offers.length && a.offers.every(o=>o.total<=30000));
assert.deepEqual(a.offers,(await sets(30000,false)).offers);
assert.equal((await sets(20,true)).offers.length,0);
console.log('OK',id,'local requests');

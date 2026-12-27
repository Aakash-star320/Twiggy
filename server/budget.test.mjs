import {test} from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_PATH=':memory:';
const {db}=await import('./db.mjs');
const {searchDishes}=await import('./catalog.mjs');
const {addItem,updateItem,previewOrder,placeOrder,getCart}=await import('./commerce.mjs');
const {executeTool}=await import('./genie/tools.mjs');
const {createConversation,getConversation}=await import('./genie/store.mjs');
const {runTurn}=await import('./genie/agent.mjs');
const user={id:'budget-u',name:'Budget Test',city:'Test City',diet:'veg',allergens:[],budget:50,address:null,lat:null,lng:null,version:0};
await db.prepare('INSERT INTO users(id,name,city,diet,allergens,budget,version) VALUES(?,?,?,?,?,?,0)').run(user.id,user.name,user.city,user.diet,'[]',user.budget);
const restaurant=db.prepare('INSERT INTO restaurants(id,name,city,cuisine,description,lat,lng,rating,is_open) VALUES(?,?,?,?,?,0,0,4,1)');
await restaurant.run('budget-r1','One','Test City','Test','');await restaurant.run('budget-r2','Two','Test City','Test','');
const dish=db.prepare("INSERT INTO dishes VALUES(?,?,?,'veg',1,0,'[]',?,10,4)");
await dish.run('budget-d1','budget-r1','First',120);await dish.run('budget-d2','budget-r1','Second',75);await dish.run('budget-d3','budget-r2','Third',60);
const result=(name,args={})=>({content:'',toolCalls:[{id:'call',type:'function',function:{name,arguments:JSON.stringify(args)}}]});
test('full-cart budget filters before pagination and includes quantity and delivery',async ()=>{
 const a=await searchDishes({max_total:150,quantity:1,sort:'price_desc',limit:1},user);assert.equal(a.total,3);assert.equal(a.items[0].id,'budget-d1');assert.equal(a.items[0].estimated_total_if_added,150);
 const b=await searchDishes({max_total:150,quantity:2},user);assert.deepEqual(b.items.map(x=>x.id),['budget-d3']);
});
test('budget is enforced on cart changes, preview and placement without treating profile budget as a cap',async ()=>{
 await addItem(user,'budget-d1',1,{max_total:150});assert.equal((await getCart(user)).total,150);
 await assert.rejects(async ()=>await addItem(user,'budget-d2',1,{max_total:224}),/exceeds/);assert.equal((await getCart(user)).items.length,1);
 const found=await searchDishes({max_total:225},user);assert.deepEqual(found.items.map(x=>x.id),['budget-d2']);assert.equal(found.items[0].estimated_total_if_added,225);
 await addItem(user,'budget-d2',1,{max_total:225});await assert.rejects(async ()=>await updateItem(user,'budget-d2',2,{max_total:225}),/exceeds/);
 await assert.rejects(async ()=>await previewOrder(user,{max_total:224}),/exceeds/);const preview=await previewOrder(user,{max_total:225});
 await db.prepare('UPDATE dishes SET price=76 WHERE id=?').run('budget-d2');try{await assert.rejects(async ()=>await placeOrder(user,preview.confirmationId),/exceeds|changed/)}finally{await db.prepare('UPDATE dishes SET price=75 WHERE id=?').run('budget-d2')}
});
test('Genie saves an explicit total budget even if the model sends only max_price',async()=>{
 const second={...user,id:'budget-u2'};await db.prepare('INSERT INTO users(id,name,city,diet,allergens,budget,version) VALUES(?,?,?,?,?,?,0)').run(second.id,second.name,second.city,second.diet,'[]',500);
 const chat=await createConversation(second,'ordering');let calls=0;const events=[];
 await runTurn({user:second,id:chat.id,message:'Find food under 150',provider:async()=>calls++===0?result('search_dishes',{max_price:150}):({content:'Any of these are 150 including delivery.',toolCalls:[]}),emit:(name,value)=>events.push({name,...value})});
 assert.equal((await getConversation(second,chat.id)).state.budget_max_total,150);const answer=events.find(e=>e.name==='text').text;assert.match(answer,/estimated cart total/);assert.doesNotMatch(answer,/Any of these are 150 including delivery/);
 const context={user:second,mode:'ordering',state:(await getConversation(second,chat.id)).state};const search=await executeTool('search_dishes',{max_price:150},context);assert.ok(search.items.every(x=>x.estimated_total_if_added<=150));
});

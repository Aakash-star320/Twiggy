import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';

process.env.DATABASE_PATH=':memory:';
const {db,importDataset}=await import('./db.mjs');
await importDataset();
const {createConversation,getConversation}=await import('./genie/store.mjs');
const {runTurn}=await import('./genie/agent.mjs');

async function createUser(){
 const user={id:randomUUID(),name:'Test',city:'Bengaluru',diet:'veg',allergens:[],budget:500,address:null,lat:null,lng:null,version:0};
 await db.prepare('INSERT INTO users(id,name,city,diet,allergens,budget,version) VALUES(?,?,?,?,?,?,0)').run(user.id,user.name,user.city,user.diet,'[]',user.budget);
 return user;
}
function call(args){return {content:'',toolCalls:[{id:'search',type:'function',function:{name:'search_dishes',arguments:JSON.stringify(args)}}]}}

test('Genie forwards sort and filters, receives backend order, and retains them for more results',async()=>{
 const user=await createUser(),conversation=await createConversation(user,'ordering');
 let firstResult,secondResult;
 async function turn(message,args,receive){
  let calls=0;
  await runTurn({user,id:conversation.id,message,provider:async(messages,definitions)=>{
   if(calls++===0){
    const search=definitions.find(d=>d.function.name==='search_dishes');
    assert.ok(search.function.parameters.properties.sort.enum.includes('price_asc'));
    return call(args);
   }
   const result=JSON.parse(messages.findLast(m=>m.role==='tool').content);
   receive(result);
   return {content:result.items.map(item=>item.name).join(', '),toolCalls:[]};
  }});
 }
 await turn('Show inexpensive vegetarian dishes',{veg_type:'veg',sort:'price_asc',limit:3},r=>{firstResult=r});
 assert.equal(firstResult.items.length,3);
 assert.deepEqual(firstResult.items.map(x=>x.price),firstResult.items.map(x=>x.price).toSorted((a,b)=>a-b));
 assert.deepEqual((await getConversation(user,conversation.id)).state.shown,firstResult.items.map(x=>x.id));
 await turn('Show more',{reuse_previous:true,offset:3},r=>{secondResult=r});
 const state=(await getConversation(user,conversation.id)).state;
 assert.equal(state.search.veg_type,'veg');
 assert.equal(state.search.sort,'price_asc');
 assert.equal(state.search.offset,3);
 assert.ok(secondResult.items.every(x=>x.veg_type==='veg'));
 assert.ok(secondResult.items.every(x=>!firstResult.items.some(y=>x.id===y.id)));
 assert.ok(firstResult.items.at(-1).price<=secondResult.items[0].price);
 assert.deepEqual(state.shown,secondResult.items.map(x=>x.id));
 const messages=(await getConversation(user,conversation.id)).messages;
 assert.equal(messages.at(-1).content,secondResult.items.map(x=>x.name).join(', '));
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_PATH=':memory:';
const {db}=await import('./db.mjs');
const {searchDishes}=await import('./catalog.mjs');
const user={id:'u',city:'Test',diet:'nonveg',allergens:[],lat:0,lng:0};
db.prepare("INSERT INTO users(id,name,city,diet,allergens,budget,lat,lng) VALUES('u','User','Test','nonveg','[]',500,0,0),('other','Other','Test','nonveg','[]',500,0,0)").run();
const restaurant=db.prepare("INSERT INTO restaurants(id,name,city,cuisine,description,lat,lng,rating,is_open) VALUES(?,?,?,?,?,0,?,?,1)");
restaurant.run('r1','One','Test','Cuisine A','',0,4);restaurant.run('r2','Two','Test','Cuisine B','',1,5);
const insert=db.prepare("INSERT INTO dishes VALUES(?,?,?,'veg',1,?,?,?,10,?)");
insert.run('a','r1','A',0,'[]',20,3);insert.run('b','r1','B',0,'[\"dairy\"]',10,4);insert.run('c','r2','C',5,'[]',30,5);
let next=0;function order(owner,status,items,created=Date.now()){db.prepare('INSERT INTO orders(id,user_id,restaurant_id,created_at,status,snapshot,cancelled_at) VALUES(?,?,?,?,?,?,?)').run('o'+next++,owner,'r1',created,status,JSON.stringify({items:items.map(([dishId,quantity])=>({dishId,quantity}))}),status==='CANCELLED'?created:null)}
const ids=q=>searchDishes({...q,limit:100},user).items.map(d=>d.id);
test('empty history defaults to dish rating and sort is applied before pagination',()=>{assert.deepEqual(ids({sort:'recommendation'}),['c','b','a']);assert.deepEqual(searchDishes({sort:'price_asc',limit:1,offset:1},user).items.map(x=>x.id),['a']);assert.equal(searchDishes({sort:'recommendation'},user).history_signal,false)});
test('one order, quantities, threshold, other users and cancelled orders',()=>{order('u','DELIVERED',[['a',2],['c',3]]);order('other','DELIVERED',[['c',10]]);order('u','CANCELLED',[['c',10]]);order('u','PLACED',[['c',10]]);assert.deepEqual(ids({sort:'recommendation'}),['c','a','b']);assert.equal(searchDishes({sort:'recommendation'},user).history_signal,true)});
test('separate orders add repeat points, quantity alone does not',()=>{order('u','DELIVERED',[['a',1]]);assert.deepEqual(ids({sort:'recommendation'}),['a','c','b']);});
test('sorts, restrictions, soft avoids and actual ETA',()=>{assert.deepEqual(ids({sort:'price_asc'}),['b','a','c']);assert.deepEqual(ids({sort:'price_desc'}),['c','a','b']);assert.deepEqual(ids({sort:'spice_desc'}),['c','a','b']);assert.deepEqual(ids({sort:'restaurant_rating'}),['c','a','b']);assert.deepEqual(ids({sort:'price_asc',avoid_allergens:['dairy']}),['a','c','b']);assert.deepEqual(ids({sort:'price_asc',avoid_allergens:['dairy'],avoid_priority:'sort'}),['b','a','c']);assert.deepEqual(ids({sort:'price_asc',exclude_allergens:['dairy']}),['a','c']);assert.deepEqual(ids({sort:'eta'}),['a','b','c']);assert.throws(()=>searchDishes({sort:'eta'},{...user,lat:null}),/coordinates/i);assert.throws(()=>searchDishes({sort:'unknown'},user),/Invalid sort/)});

test('all rating and spice directions are validated and stable',()=>{for(const [sort,field,sign] of [['rating','rating',-1],['rating_asc','rating',1],['spice_asc','spice_level',1],['spice_desc','spice_level',-1],['restaurant_rating','restaurant',-1],['restaurant_rating_asc','restaurant',1]]){const rows=searchDishes({sort,limit:100},user).items;const value=x=>field==='restaurant'?x.restaurant.rating:x[field];assert.ok(rows.every((x,i)=>i===0||sign*(value(x)-value(rows[i-1]))>=0),sort);assert.deepEqual(rows.map(x=>x.id),searchDishes({sort,limit:100},user).items.map(x=>x.id))}});
test('history window contains at most the latest 30 delivered orders',()=>{db.prepare('DELETE FROM orders').run();const base=Date.now()-100000;order('u','DELIVERED',[['c',1]],base);for(let i=1;i<=30;i++)order('u','DELIVERED',[['a',1]],base+i);assert.deepEqual(ids({sort:'recommendation'}),['a','b','c'])});

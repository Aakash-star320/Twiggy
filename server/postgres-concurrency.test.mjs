import {test} from 'node:test';
import assert from 'node:assert/strict';
process.env.DATABASE_PATH=':memory:';
const {db,importDataset}=await import('./db.mjs');await importDataset();
const {evalToken,authenticate}=await import('./auth.mjs');
const {addItem,previewOrder,placeOrder,getCart}=await import('./commerce.mjs');
const user=async()=>await authenticate((await evalToken({city:'Pune',diet:'veg',allergens:[],budget:500})).token);
const dishes=await db.prepare("SELECT d.id,d.restaurant_id FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id WHERE r.city='Pune' AND r.is_open=1 AND d.veg_type='veg' ORDER BY d.id").all();

test('one preview places exactly one order when confirmed twice at once',async()=>{
 const u=await user();await addItem(u,dishes[0].id);const {confirmationId}=await previewOrder(u);
 const results=await Promise.allSettled([placeOrder(u,confirmationId),placeOrder(u,confirmationId),placeOrder(u,confirmationId)]);
 assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
 assert.equal((await db.prepare('SELECT COUNT(*) AS n FROM orders WHERE user_id=?').get(u.id)).n,1);
});
test('simultaneous additions neither lose quantity nor mix restaurants',async()=>{
 const u=await user(),other=dishes.find(d=>d.restaurant_id!==dishes[0].restaurant_id);
 await Promise.all([addItem(u,dishes[0].id),addItem(u,dishes[0].id),addItem(u,dishes[0].id)]);
 assert.equal((await getCart(u)).items[0].quantity,3);
 const v=await user();await Promise.allSettled([addItem(v,dishes[0].id),addItem(v,other.id)]);
 assert.equal((await getCart(v)).items.length,1);
});
test('a failed transaction rolls back and the next one still runs',async()=>{
 const u=await user();
 await assert.rejects(db.transaction(u.id,async()=>{await db.prepare('INSERT INTO cart_items(user_id,dish_id,quantity) VALUES(?,?,?)').run(u.id,dishes[0].id,1);throw new Error('stop')}),/stop/);
 assert.equal((await getCart(u)).items.length,0);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
process.env.DATABASE_PATH=':memory:';
const {app}=await import('./app.mjs');
const {db}=await import('./db.mjs');
const {authenticate}=await import('./auth.mjs');
const {createConversation,getConversation,saveState}=await import('./genie/store.mjs');
const dish=await db.prepare("SELECT d.id,d.price FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id WHERE r.city='Bengaluru' AND r.is_open=1 AND d.veg_type='veg' LIMIT 1").get();
async function setup(){const token=(await request(app).post('/api/eval/token').send({city:'Bengaluru',diet:'veg',allergens:[],budget:500})).body.token;const user=await authenticate(token);const chat=await createConversation(user,'ordering');return {token,user,chat,auth:{Authorization:`Bearer ${token}`,'X-Genie-Conversation-Id':chat.id}}}
async function update(ctx,fn){const state=(await getConversation(ctx.user,ctx.chat.id)).state;fn(state);await saveState(ctx.user,ctx.chat.id,state)}
test('direct preview respects the active conversation budget and keeps normal clients independent',async()=>{
 const ctx=await setup();await request(app).post('/api/cart').set('Authorization',`Bearer ${ctx.token}`).send({dishId:dish.id}).expect(200);
 await update(ctx,s=>{s.budget_max_total=1});
 const blocked=await request(app).post('/api/preview').set(ctx.auth).send({}).expect(409);assert.match(blocked.body.error,/exceeds/);
 await request(app).post('/api/preview').set('Authorization',`Bearer ${ctx.token}`).send({}).expect(200);
});
test('stricter chat restrictions invalidate an older direct preview at order time',async()=>{
 const ctx=await setup();await request(app).post('/api/cart').set(ctx.auth).send({dishId:dish.id}).expect(200);
 const preview=await request(app).post('/api/preview').set(ctx.auth).send({}).expect(200);
 await update(ctx,s=>{s.budget_max_total=1});
 await request(app).post('/api/orders').set(ctx.auth).send({confirmationId:preview.body.confirmationId}).expect(409);
 assert.equal((await request(app).get('/api/cart').set(ctx.auth).expect(200)).body.items.length,1);
});
test('unsupported restrictions and foreign conversations fail closed while cart reductions remain available',async()=>{
 const ctx=await setup(),other=await setup();
 await request(app).post('/api/cart').set(ctx.auth).send({dishId:dish.id,quantity:2}).expect(200);
 await update(ctx,s=>{s.unsupportedRestrictions=['sesame']});
 await request(app).post('/api/preview').set(ctx.auth).send({}).expect(409);
 await request(app).post('/api/cart').set(ctx.auth).send({dishId:dish.id}).expect(409);
 await request(app).patch(`/api/cart/${dish.id}`).set(ctx.auth).send({quantity:1}).expect(200);
 await request(app).delete(`/api/cart/${dish.id}`).set(ctx.auth).expect(200);
 await request(app).post('/api/preview').set({...ctx.auth,'X-Genie-Conversation-Id':other.chat.id}).send({}).expect(404);
});
test('direct cart additions enforce conversation allergen and diet restrictions',async()=>{
 const ctx=await setup();
 const peanut=await db.prepare("SELECT d.id FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id WHERE r.city='Bengaluru' AND r.is_open=1 AND d.veg_type='veg' AND EXISTS(SELECT 1 FROM jsonb_array_elements_text(d.allergens::jsonb) WHERE value='peanut') LIMIT 1").get();
 await update(ctx,s=>{s.allergies=['peanut']});
 const blocked=await request(app).post('/api/cart').set(ctx.auth).send({dishId:peanut.id}).expect(409);assert.match(blocked.body.error,/allergen/);
 const notJain=await db.prepare("SELECT d.id FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id WHERE r.city='Bengaluru' AND r.is_open=1 AND d.veg_type='veg' AND d.jain_friendly=0 LIMIT 1").get();
 await update(ctx,s=>{s.hard.diet='jain'});
 await request(app).post('/api/cart').set(ctx.auth).send({dishId:notJain.id}).expect(409);
});

import {test} from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
process.env.DATABASE_PATH=':memory:';
process.env.GROQ_API_KEY='test-key';
const {app}=await import('./app.mjs');
const {authenticate}=await import('./auth.mjs');
const {createConversation}=await import('./genie/store.mjs');
async function setup(){const token=(await request(app).post('/api/eval/token').send({city:'Bengaluru',diet:'veg',allergens:[],budget:500})).body.token;const chat=await createConversation((await authenticate(token)),'ordering');return {auth:{Authorization:`Bearer ${token}`},base:`/api/genie/conversations/${chat.id}`}}

test('transcription sends English audio to Groq and returns the text',async t=>{
 const ctx=await setup();let sent;t.mock.method(globalThis,'fetch',async(url,options)=>{sent={url,form:options.body};return Response.json({text:' Paneer please '})});
 const result=await request(app).post(`${ctx.base}/transcribe`).set(ctx.auth).set('Content-Type','audio/webm;codecs=opus').send(Buffer.from('clip')).expect(200);
 assert.equal(result.body.text,'Paneer please');assert.match(sent.url,/audio\/transcriptions$/);assert.equal(sent.form.get('language'),'en');assert.equal(sent.form.get('model'),'whisper-large-v3-turbo');
});
test('speech returns WAV audio and rejects text over the model limit',async t=>{
 const ctx=await setup();t.mock.method(globalThis,'fetch',async()=>new Response(Buffer.from('RIFF')));
 const result=await request(app).post(`${ctx.base}/speech`).set(ctx.auth).send({text:'Your cart is ready.'}).expect(200);assert.match(result.headers['content-type'],/audio\/wav/);
 await request(app).post(`${ctx.base}/speech`).set(ctx.auth).send({text:'a'.repeat(201)}).expect(400);
});
test('voice routes need a signed-in owner of the chat and reject non-audio uploads',async t=>{
 const ctx=await setup(),other=await setup();t.mock.method(globalThis,'fetch',async()=>assert.fail('Groq must not be called'));
 await request(app).post(`${ctx.base}/speech`).send({text:'hi'}).expect(401);
 await request(app).post(`${ctx.base}/speech`).set(other.auth).send({text:'hi'}).expect(404);
 await request(app).post(`${ctx.base}/transcribe`).set(ctx.auth).set('Content-Type','text/plain').send('hi').expect(400);
});

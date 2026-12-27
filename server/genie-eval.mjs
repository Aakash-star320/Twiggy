/** Exploratory Genie evaluation. Uses real Groq only. Does not certify MCP or full task success. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
if(!process.env.GROQ_API_KEY){console.error('Set GROQ_API_KEY before running. This evaluation makes paid provider requests.');process.exit(1)}
process.env.DATABASE_PATH=':memory:';
const {importDataset}=await import('./db.mjs');await importDataset();
const {evalToken,authenticate}=await import('./auth.mjs');
const {createConversation}=await import('./genie/store.mjs');const {runTurn}=await import('./genie/agent.mjs');
const intents=JSON.parse(readFileSync('dataset/twiggy_genie_v1/intents.json','utf8')).slice(0,25),results=[];
for(const sample of intents){const profile=sample.profile||{};const user=await authenticate((await evalToken({city:profile.city||'Bengaluru',diet:profile.diet||'veg',allergens:profile.allergens||[],budget:profile.budget??500})).token);const chat=await createConversation(user,'ordering');const events=[],start=Date.now();let error=null;try{await runTurn({user,id:chat.id,message:sample.text,emit:(type,data)=>events.push({type,data})})}catch(e){error=e.message}const metric=events.find(e=>e.type==='metrics')?.data||{};results.push({intentId:sample.id,latencyMs:Date.now()-start,toolCalls:events.filter(e=>e.type==='tool'&&e.data.status==='complete').length,usage:metric.usage||null,error,assistant:events.filter(e=>e.type==='text').map(e=>e.data.text).join(''),taskSuccess:'requires manual review',constraintViolations:'requires manual review'});console.log(`Intent ${sample.id}: ${error?'error':'completed; review needed'}`)}
mkdirSync('.qa',{recursive:true});writeFileSync('.qa/genie-exploratory-eval.json',JSON.stringify({model:process.env.GROQ_MODEL||'openai/gpt-oss-20b',note:'Single-turn exploratory output; human review required. Not an MCP end-to-end evaluation. No inferred success or cost.',results},null,2));console.log('Saved .qa/genie-exploratory-eval.json');

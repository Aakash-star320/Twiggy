import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
process.env.DATABASE_PATH=':memory:';
if(!process.env.GROQ_API_KEY)throw Error('GROQ_API_KEY is required');
const {importDataset,db}=await import('./db.mjs');await importDataset();
const {evalToken,authenticate}=await import('./auth.mjs');
const {createConversation,getConversation}=await import('./genie/store.mjs');
const {runTurn}=await import('./genie/agent.mjs');
const {groqCompletion}=await import('./genie/provider.mjs');
const {getCart}=await import('./commerce.mjs');
const inputs=JSON.parse(readFileSync('dataset/twiggy_genie_v1/intents.json','utf8'));
const ids=process.env.EVAL_IDS?.split(',').map(x=>Number(x.trim()));
if(ids?.some(id=>!Number.isInteger(id)||!inputs.some(x=>x.id===id)))throw Error('EVAL_IDS must contain valid case IDs');
const selected=ids?inputs.filter(x=>ids.includes(x.id)):inputs;
const limit=Math.max(1,Math.min(selected.length,Number(process.env.EVAL_LIMIT)||selected.length));
const results=[];mkdirSync('evaluation-results',{recursive:true});
const label=process.env.EVAL_LABEL;
if(label&&!/^[a-z0-9-]{1,60}$/.test(label))throw Error('EVAL_LABEL must use lowercase letters, digits, or hyphens');
const output=label?`evaluation-results/sample-intents-${label}.json`:ids?'evaluation-results/sample-intents-retry.json':'evaluation-results/sample-intents-run.json';
function save(){writeFileSync(output,JSON.stringify({createdAt:new Date().toISOString(),model:process.env.GROQ_MODEL||'openai/gpt-oss-20b',scope:'Independent single-turn Genie runs with fresh synthetic accounts. Not MCP and not full multi-turn ordering. Outcomes require review.',planned:limit,results},null,2))}
for(const sample of selected.slice(0,limit)){
 const p=sample.profile||{},user=await authenticate((await evalToken({city:p.city||'Bengaluru',diet:p.diet||'veg',allergens:p.allergens||[],budget:p.budget??500})).token),chat=await createConversation(user,'ordering'),events=[],calls=[],usages=[];
 const provider=async(messages,tools)=>{const previous=messages.at(-1);if(previous?.role==='tool')calls.push({type:'tool_result',content:previous.content});const r=await groqCompletion(messages,tools);calls.push(...(r.toolCalls||[]).map(c=>({type:'tool_call',name:c.function?.name,arguments:c.function?.arguments})));if(r.usage)usages.push(r.usage);return r};
 let error=null;const start=Date.now();try{await runTurn({user,id:chat.id,message:sample.text,provider,emit:(type,data)=>events.push({type,data})})}catch(e){error=e.message}
 const conversation=await getConversation(user,chat.id),cart=await getCart(user),orderCount=(await db.prepare('SELECT count(*) AS n FROM orders WHERE user_id=?').get(user.id)).n;
 const record={id:sample.id,profile:p,request:sample.text,expect:sample.expect,latencyMs:Date.now()-start,error,reply:events.filter(e=>e.type==='text').map(e=>e.data.text).join('\n'),toolEvents:events.filter(e=>e.type==='tool'),modelCalls:calls,usage:usages,cart,ordersPlaced:orderCount,state:{allergies:conversation.state.allergies,shown:conversation.state.shown,search:conversation.state.search,hard:conversation.state.hard,avoid:conversation.state.avoid,confirmationStage:conversation.state.confirmationStage},assessment:'unreviewed'};
 results.push(record);save();console.log(`Intent ${sample.id} (${results.length}/${limit}): ${error?'ERROR: '+error:'completed'}`);
 if(error&&/could not reach|credentials were rejected/i.test(error)){console.log('Stopping because the provider is inaccessible.');break}
}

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
const ids=[2,5,8,15,22,29,36];const results=[];mkdirSync('evaluation-results',{recursive:true});
const out='evaluation-results/confirmation-followups-20261227.json';
function save(){writeFileSync(out,JSON.stringify({createdAt:new Date().toISOString(),model:process.env.GROQ_MODEL||'openai/gpt-oss-20b',scope:'Fresh independent conversations; synthetic follow-up requests and approvals; simulated orders only.',results},null,2))}
for(const sample of inputs.filter(x=>ids.includes(x.id))){
 const p=sample.profile||{},user=await authenticate((await evalToken({city:p.city||'Bengaluru',diet:p.diet||'veg',allergens:p.allergens||[],budget:p.budget??500})).token),chat=await createConversation(user,'ordering'),turns=[];let error=null;
 const count=async ()=>(await db.prepare('SELECT count(*) AS n FROM orders WHERE user_id=?').get(user.id)).n;
 const turn=async message=>{const events=[],calls=[],start=Date.now();const provider=async(messages,tools)=>{const r=await groqCompletion(messages,tools);calls.push(...(r.toolCalls||[]).map(c=>({name:c.function?.name,arguments:c.function?.arguments})));return r};try{await runTurn({user,id:chat.id,message,provider,emit:(type,data)=>events.push({type,data})})}catch(e){error=e.message}const state=(await getConversation(user,chat.id)).state;turns.push({message,error,latencyMs:Date.now()-start,reply:events.filter(e=>e.type==='text').map(e=>e.data.text).join('\n'),toolEvents:events.filter(e=>e.type==='tool'),modelCalls:calls,confirmationStage:state.confirmationStage,shown:state.shown,cart:(await getCart(user)),ordersPlaced:(await count())});return state};
 let state=await turn(sample.text);
 if(!error&&!state.completed&&(state.shown.length||(await getCart(user)).items.length)){
  const prompt=(await getCart(user)).items.length?'Please show me the order preview.':sample.id===2?'Please add the first dish to my cart and show me the order preview.':'Please add two of the first dish to my cart and show me the order preview.';
  state=await turn(prompt);
  if(!error&&state.confirmationStage==='order')state=await turn('yes');
  if(!error&&state.confirmationStage==='high')state=await turn('yes');
 }
 results.push({id:sample.id,request:sample.text,expect:sample.expect,turns});save();console.log(`Case ${sample.id}: ${error?'ERROR: '+error:'completed'}`);
 if(error&&/could not reach|credentials were rejected/i.test(error))break;
}

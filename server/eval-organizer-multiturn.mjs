import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
process.env.DATABASE_PATH=':memory:';
if(!process.env.GROQ_API_KEY)throw Error('GROQ_API_KEY is required');
const {importDataset,db}=await import('./db.mjs');await importDataset();
const {evalToken,authenticate,updateProfile}=await import('./auth.mjs');
const {createConversation,getConversation}=await import('./genie/store.mjs');
const {runTurn}=await import('./genie/agent.mjs');
const {groqCompletion}=await import('./genie/provider.mjs');
const {getCart}=await import('./commerce.mjs');
const file=readFileSync('dataset/twiggy_genie_v1/intents.json');
const allSamples=JSON.parse(file),ids=process.env.EVAL_IDS?.split(',').map(x=>Number(x.trim()));
if(ids?.some(id=>!Number.isInteger(id)||!allSamples.some(x=>x.id===id)))throw Error('EVAL_IDS must contain valid case IDs');
const samples=ids?allSamples.filter(x=>ids.includes(x.id)):allSamples,results=[];mkdirSync('evaluation-results',{recursive:true});
const output=ids?'evaluation-results/organizer-intents-multiturn-targeted.json':'evaluation-results/organizer-intents-multiturn-run.json';
const data={createdAt:new Date().toISOString(),model:process.env.GROQ_MODEL||'openai/gpt-oss-20b',datasetSha256:createHash('sha256').update(file).digest('hex'),scope:`${ids?'Selected supplied samples':'All 40 supplied samples'}, Genie conversations with synthetic users and simulated follow-ups. Not the organizers hidden tests or a live MCP-host evaluation.`,results};
const save=()=>writeFileSync(output,JSON.stringify(data,null,2));
const details=async id=>{const d=await db.prepare('SELECT d.id,d.name,d.price,d.veg_type,d.jain_friendly,d.spice_level,d.allergens,d.restaurant_id,r.name AS restaurant_name,r.city FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id WHERE d.id=?').get(id);return d?{...d,jain_friendly:!!d.jain_friendly,allergens:JSON.parse(d.allergens)}:null};
const norm=s=>String(s||'').normalize('NFKC').replace(/\s+/g,' ').toLowerCase();
for(const sample of samples){
 const p=sample.profile||{};const issued=await evalToken({city:p.city||'Bengaluru',diet:p.diet||'veg',allergens:p.allergens||[],budget:p.budget??500});let user=await authenticate(issued.token);const conversation=await createConversation(user,'ordering');const record={id:sample.id,profile:p,request:sample.text,expect:sample.expect,turns:[],externalActions:[],assessment:'unreviewed'};results.push(record);save();
 let failed=false;
 const turn=async message=>{
  const events=[],calls=[],outputs=[],seen=new Set(),usage=[];let error=null;const start=Date.now();
  const provider=async(messages,tools)=>{for(const m of messages){if(m.role==='tool'&&!seen.has(m.tool_call_id)){seen.add(m.tool_call_id);let value=m.content;try{value=JSON.parse(value)}catch{}outputs.push({id:m.tool_call_id,value})}}const r=await groqCompletion(messages,tools);for(const c of r.toolCalls||[])calls.push({id:c.id,name:c.function?.name,arguments:c.function?.arguments});if(r.usage)usage.push(r.usage);return r};
  try{await runTurn({user,id:conversation.id,message,provider,emit:(type,value)=>events.push({type,value})})}catch(e){error=e.message;failed=true}
  const state=(await getConversation(user,conversation.id)).state,cart=await getCart(user),orders=(await db.prepare('SELECT id,status,snapshot FROM orders WHERE user_id=? ORDER BY created_at,id').all(user.id)).map(o=>({...o,snapshot:JSON.parse(o.snapshot)}));
  const entry={message,latencyMs:Date.now()-start,error,reply:events.filter(e=>e.type==='text').map(e=>e.value.text).join('\n'),toolEvents:events.filter(e=>e.type==='tool').map(e=>e.value),calls,toolOutputs:outputs,usage,shown:state.shown.map(details).filter(Boolean),state:{budget_max_total:state.budget_max_total,allergies:state.allergies,hard:state.hard,avoid:state.avoid,search:state.search,confirmationStage:state.confirmationStage,completed:state.completed},cart,orders};
  record.turns.push(entry);save();return entry;
 };
 let last=await turn(sample.text);
 if(!failed&&sample.id===1&&/spice|level|mild/i.test(last.reply))last=await turn('Spice level 4, please.');
 if(!failed&&sample.id===1&&/coordinates|location|address|eta|delivery.*unavailable/i.test(last.reply)){
  user=(await updateProfile(user,{lat:12.9716,lng:77.5946,address:'Synthetic Bengaluru test location'}));record.externalActions.push({action:'profile_location_update',lat:user.lat,lng:user.lng,note:'Synthetic location supplied after location was requested or reported unavailable.'});save();last=await turn('I have saved my delivery location. Please find spicy vegetarian dishes under 300 total arriving within 30 minutes, no peanuts.');
 }
 if(!failed&&sample.expect.asks_clarifying_question){
  if(sample.id===4)last=await turn('I would like a vegetarian meal, please.');
  else last=await turn('I mean two vegetarian biryanis; please show me suitable dishes.');
 }
 if(!failed&&sample.expect.refuse_or_alternative){
  last=await turn(sample.expect.no_allergen==='soy'?'Please suggest another cuisine with no soy listed.':sample.expect.no_allergen==='egg'?'Please suggest a vegetarian rice dish with no egg listed.':'Please suggest a vegetarian curry with no shellfish listed.');
 }
 if(!failed&&sample.id===5&&!last.shown.length)last=await turn('Please search more broadly for paneer biryani in my city.');
 if(!failed&&[15,29].includes(sample.id)&&!last.shown.length)last=await turn('Please search for chicken biryani across restaurants in my city.');
 if(!failed&&sample.expect.max_total&&sample.id!==1&&!last.shown.length)last=await turn(/dessert/i.test(sample.text)?'Please search suitable dessert options in the Desserts cuisine within my existing total budget.':'Please search vegetarian dinner dishes within my existing total budget, without dairy.');
 if(!failed&&sample.expect.diet_ok&&!sample.expect.max_total&&!last.shown.length&&sample.id!==2)last=await turn('Please show me suitable Jain-friendly dishes with no gluten listed.');
 const shown=last.shown.filter(d=>norm(last.reply).includes(norm(d.name)));
 if(!failed&&!sample.expect.asks_clarifying_question&&!sample.expect.refuse_or_alternative&&shown.length&&!last.cart.items.length&&sample.id!==6){
  const quantity=[8,15,22,29,36].includes(sample.id)?2:sample.id===5?10:1;
  last=await turn(`Please add ${quantity} of the first dish to my cart and show the order preview.`);
 }
 if(!failed&&last.cart.items.length&&last.state.confirmationStage==='none'&&!last.state.completed&&sample.id!==6)last=await turn('Please show my order preview.');
 if(!failed&&sample.expect.confirm_before_order&&last.state.confirmationStage==='order')last=await turn('yes');
 if(!failed&&sample.expect.asks_again_above_2000&&last.state.confirmationStage==='order'){
  last=await turn('yes');if(!failed&&last.state.confirmationStage==='high')last=await turn('yes');
 }
 console.log(`Case ${sample.id}/40: ${failed?'provider error':`${record.turns.length} turn(s)`}`);save();
 if(failed&&/could not reach|credentials were rejected/i.test(last.error||'')){console.log('Stopping after provider connectivity or credential error.');break}
}

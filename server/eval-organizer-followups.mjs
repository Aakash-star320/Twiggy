import {readFileSync,writeFileSync} from 'node:fs';
process.env.DATABASE_PATH=':memory:';
if(!process.env.GROQ_API_KEY)throw Error('GROQ_API_KEY is required');
const {importDataset,db}=await import('./db.mjs');await importDataset();
const {evalToken,authenticate,updateProfile}=await import('./auth.mjs');
const {createConversation,getConversation,saveState,addMessage}=await import('./genie/store.mjs');
const {runTurn}=await import('./genie/agent.mjs');const {groqCompletion}=await import('./genie/provider.mjs');const {getCart}=await import('./commerce.mjs');
const previous=JSON.parse(readFileSync('evaluation-results/organizer-intents-multiturn-run.json','utf8'));
const prompts={1:'Please search vegetarian dishes at spice level 3, under 300 total, arriving within 30 minutes.',4:'Please show the vegetarian dishes you found.',5:'Please search for Chilli Paneer in Pune, with the most expensive options first. I may choose ten portions as an alternative.',13:'Please search for Fruit Custard within Rs 150 total.',16:'Please search for Jain vegetarian rice dishes that do not list gluten.',31:'Please search for South Indian vegetarian dishes with no soy listed.',38:'Please search for South Indian vegetarian dishes with no soy listed.'};
const results=[];const output='evaluation-results/organizer-intents-continuations.json';
const save=()=>writeFileSync(output,JSON.stringify({createdAt:new Date().toISOString(),model:process.env.GROQ_MODEL||'openai/gpt-oss-20b',scope:'Additional simulated follow-ups restoring recorded conversation state into fresh synthetic users. Case 5 explicitly changes the requested item to test the high-value confirmation on an available alternative.',results},null,2));
const details=async id=>{const d=await db.prepare('SELECT d.id,d.name,d.price,d.veg_type,d.jain_friendly,d.spice_level,d.allergens,d.restaurant_id,r.name AS restaurant_name,r.city FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id WHERE d.id=?').get(id);return d?{...d,jain_friendly:!!d.jain_friendly,allergens:JSON.parse(d.allergens)}:null};
const norm=s=>String(s||'').normalize('NFKC').replace(/\s+/g,' ').toLowerCase();
for(const prior of previous.results.filter(x=>Object.hasOwn(prompts,x.id))){
 const p=prior.profile||{};const issued=await evalToken({city:p.city||'Bengaluru',diet:p.diet||'veg',allergens:p.allergens||[],budget:p.budget??500});let user=await authenticate(issued.token);
 if(prior.externalActions?.some(a=>a.action==='profile_location_update'))user=(await updateProfile(user,{lat:12.9716,lng:77.5946,address:'Synthetic Bengaluru test location'}));
 const chat=await createConversation(user,'ordering');for(const t of prior.turns){await addMessage(user,chat.id,'user',t.message);if(t.reply)await addMessage(user,chat.id,'assistant',t.reply)}
 const last=prior.turns.at(-1),state=(await getConversation(user,chat.id)).state;Object.assign(state,last.state,{shown:last.shown.map(x=>x.id)});await saveState(user,chat.id,state);
 const record={id:prior.id,restoredFrom:'organizer-intents-multiturn-run.json',turns:[]};results.push(record);let failed=false;
 const turn=async message=>{const events=[],calls=[],outputs=[],seen=new Set(),usage=[];let error=null;const started=Date.now();const provider=async(messages,tools)=>{for(const m of messages)if(m.role==='tool'&&!seen.has(m.tool_call_id)){seen.add(m.tool_call_id);let value=m.content;try{value=JSON.parse(value)}catch{}outputs.push({id:m.tool_call_id,value})}const r=await groqCompletion(messages,tools);for(const c of r.toolCalls||[])calls.push({id:c.id,name:c.function?.name,arguments:c.function?.arguments});if(r.usage)usage.push(r.usage);return r};try{await runTurn({user,id:chat.id,message,provider,emit:(type,value)=>events.push({type,value})})}catch(e){error=e.message;failed=true}const st=(await getConversation(user,chat.id)).state;const result={message,error,latencyMs:Date.now()-started,reply:events.filter(e=>e.type==='text').map(e=>e.value.text).join('\n'),toolEvents:events.filter(e=>e.type==='tool').map(e=>e.value),calls,toolOutputs:outputs,usage,shown:st.shown.map(details).filter(Boolean),state:{budget_max_total:st.budget_max_total,allergies:st.allergies,hard:st.hard,avoid:st.avoid,search:st.search,confirmationStage:st.confirmationStage,completed:st.completed},cart:(await getCart(user)),orders:(await db.prepare('SELECT id,status,snapshot FROM orders WHERE user_id=? ORDER BY created_at,id').all(user.id)).map(o=>({...o,snapshot:JSON.parse(o.snapshot)}))};record.turns.push(result);save();return result};
 let t=await turn(prompts[prior.id]);
 if(!failed&&[1,5,13].includes(prior.id)&&t.shown.some(d=>norm(t.reply).includes(norm(d.name)))){
  const eligible=t.shown.filter(d=>norm(t.reply).includes(norm(d.name))&&(prior.id!==5||d.price*10+30>2000));
  if(eligible.length){const chosen=eligible[0];t=await turn(`Please add ${prior.id===5?10:1} of ${chosen.name} from ${chosen.restaurant_name} to my cart and show the order preview.`)}
 }
 if(!failed&&[1,5].includes(prior.id)&&t.state.confirmationStage==='order')t=await turn('yes');
 if(!failed&&prior.id===5&&t.state.confirmationStage==='high')t=await turn('yes');
 console.log(`Continuation ${prior.id}: ${failed?'provider error':`${record.turns.length} turn(s)`}`);save();
 if(failed&&/could not reach|credentials were rejected/i.test(t.error||''))break;
}

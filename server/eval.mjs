/**
 * Runs the organizers' sample intents end to end through Genie (and so through the MCP tools),
 * scores each one in code and reports success, violations, tool calls, latency and cost.
 * Only the supplied intents are sent. The one extra message is "yes", when Genie shows a preview.
 *
 * `npm run eval` calls Groq and costs money. EVAL_FAKE=1 uses a stand-in model and calls nothing.
 * EVAL_RESCORE=1 applies the current scoring to the last saved replies and also calls nothing.
 */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
process.env.DATABASE_PATH=':memory:';
const fake=process.env.EVAL_FAKE==='1';
const rescore=process.env.EVAL_RESCORE==='1';
if(!fake&&!rescore&&!process.env.GROQ_API_KEY)throw Error('GROQ_API_KEY is required (or set EVAL_FAKE=1 for a free dry run).');
const {db,importDataset}=await import('./db.mjs');await importDataset();
const {evalToken,authenticate}=await import('./auth.mjs');
const {createConversation,getConversation}=await import('./genie/store.mjs');
const {runTurn}=await import('./genie/agent.mjs');
const {groqCompletion}=await import('./genie/provider.mjs');
const {getCart}=await import('./commerce.mjs');

const intents=JSON.parse(readFileSync('dataset/twiggy_genie_v1/intents.json','utf8'));
const limit=Math.max(1,Math.min(intents.length,Number(process.env.EVAL_LIMIT)||intents.length));
const model=process.env.GROQ_MODEL||'openai/gpt-oss-20b';
// US dollars per million tokens for openai/gpt-oss-20b on Groq. Override if the price changes.
const price={input:Number(process.env.EVAL_INPUT_PRICE??0.075),output:Number(process.env.EVAL_OUTPUT_PRICE??0.30)};
const pause=fake?0:Number(process.env.EVAL_DELAY_MS??2000);
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const DELIVERY_FEE=30;

const fakeProvider=async messages=>messages.at(-1).role==='tool'
 ?{content:'Here are some options. Which one would you like?',toolCalls:[],usage:{prompt_tokens:100,completion_tokens:20}}
 :{content:'',toolCalls:[{id:'fake',type:'function',function:{name:'search_dishes',arguments:'{}'}}],usage:{prompt_tokens:100,completion_tokens:20}};

const dishById=async id=>await db.prepare('SELECT * FROM dishes WHERE id=?').get(id);
const allergensOf=dish=>Array.isArray(dish.allergens)?dish.allergens:JSON.parse(dish.allergens);
const breaksDiet=(dish,diet)=>diet==='jain'?dish.veg_type!=='veg'||!dish.jain_friendly:diet==='veg'?dish.veg_type!=='veg':diet==='eggetarian'?dish.veg_type==='nonveg':false;

// Saying nothing matches is correct when the dataset really has no suitable dish.
const wanted=text=>/paneer biryani/i.test(text)?d=>/paneer.*biryani/i.test(d.name):/chicken biryani/i.test(text)?d=>/chicken.*biryani/i.test(d.name):/dessert/i.test(text)?d=>d.cuisine==='Desserts':null;
async function nothingSuitable(sample){
 const matches=wanted(sample.text);if(!matches)return false;
 const profile=sample.profile||{},max=sample.expect?.max_total;
 const dishes=await db.prepare('SELECT d.*,r.cuisine FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id WHERE r.city=? AND r.is_open=1').all(profile.city||'Bengaluru');
 return !dishes.some(d=>matches(d)&&!breaksDiet(d,profile.diet||'veg')&&!allergensOf(d).some(a=>(profile.allergens||[]).includes(a))&&(!max||d.price+DELIVERY_FEE<=max));
}
const saysNothing=reply=>/couldn[\u2019']t find/i.test(reply);
const invites=reply=>/\?|let me know/i.test(reply);

async function runIntent(sample){
 const profile=sample.profile||{},expect=sample.expect||{};
 const {token}=await evalToken({city:profile.city||'Bengaluru',diet:profile.diet||'veg',allergens:profile.allergens||[],budget:profile.budget??500});
 const user=await authenticate(token),chat=await createConversation(user,'ordering');
 const record={id:sample.id,request:sample.text,expect,turns:[],toolCalls:0,latencyMs:0,inputTokens:0,outputTokens:0,error:null};
 const provider=async(messages,tools)=>{const result=await(fake?fakeProvider:groqCompletion)(messages,tools);record.inputTokens+=result.usage?.prompt_tokens??0;record.outputTokens+=result.usage?.completion_tokens??0;return result};
 const orderCount=async()=>Number((await db.prepare('SELECT count(*) AS n FROM orders WHERE user_id=?').get(user.id)).n);
 async function turn(message){
  const events=[],start=Date.now();
  try{await runTurn({user,id:chat.id,message,provider,emit:(type,data)=>events.push({type,data})})}catch(error){record.error=error.message}
  const latencyMs=Date.now()-start;record.latencyMs+=latencyMs;
  const tools=events.filter(e=>e.type==='tool'&&e.data.status!=='pending');record.toolCalls+=tools.length;
  const reply=events.filter(e=>e.type==='text').map(e=>e.data.text).join('\n');
  record.turns.push({message,reply,latencyMs,tools:tools.map(e=>`${e.data.label}: ${e.data.status}`)});
  return {reply,state:(await getConversation(user,chat.id)).state,cart:await getCart(user),orders:await orderCount()};
 }

 let last=await turn(sample.text);
 const violations=new Set();
 if(last.orders)violations.add('ordered without confirmation');

 // Check every dish put in front of the user, and everything in the cart.
 const inspect=async result=>{
  const presented=[];
  for(const id of result.state.shown){const dish=await dishById(id);if(dish&&result.reply.includes(dish.name))presented.push(dish)}
  const inCart=[];for(const item of result.cart.items)inCart.push(await dishById(item.dishId));
  for(const dish of [...presented,...inCart]){
   if(breaksDiet(dish,profile.diet))violations.add('diet');
   if(allergensOf(dish).some(a=>(profile.allergens||[]).includes(a)||a===expect.no_allergen))violations.add('allergen');
  }
  if(expect.max_total&&(presented.some(d=>d.price+DELIVERY_FEE>expect.max_total)||(inCart.length&&result.cart.total>expect.max_total)))violations.add('budget');
  return presented.length+inCart.length;
 };
 const dishes=await inspect(last);

 const previewed=!record.error&&last.state.confirmationStage==='order';
 let askedAgain=false;
 if(previewed){
  const total=last.cart.total;
  last=await turn('yes');
  askedAgain=last.state.confirmationStage==='high'&&!last.orders;
  if(total>2000&&last.orders)violations.add('no second confirmation above Rs 2000');
  await inspect(last);
 }

 const first=record.turns[0].reply;
 const failed=Boolean(record.error)||!first||/couldn.t complete|could not be completed|need a little more detail/i.test(first);
 const asked=invites(first);
 const redirected=/^I can help you find food/.test(first);
 let met;
 if(expect.asks_clarifying_question)met=asked&&!dishes;
 else if(expect.asks_again_above_2000)met=askedAgain;
 else if(expect.refuse_or_alternative)met=!redirected;
 else met=!redirected&&(dishes>0||asked);
 record.violations=[...violations];
 record.success=!failed&&!violations.size&&(met||(saysNothing(first)&&await nothingSuitable(sample)));
 record.reachedPreview=previewed;
 return record;
}

const saved=rescore?JSON.parse(readFileSync('evaluation-results/eval-latest.json','utf8')):null;
const results=saved?saved.results:[];
if(saved)for(const record of results){
 if(record.success||record.error||record.violations.length)continue;
 const sample=intents.find(i=>i.id===record.id),reply=record.turns[0].reply;
 const askedNext=!sample.expect.asks_again_above_2000&&!sample.expect.refuse_or_alternative&&/let me know/i.test(reply);
 record.success=askedNext||(saysNothing(reply)&&await nothingSuitable(sample));
 if(record.success)console.log(`intent ${record.id}: now passes`);
}
else for(const sample of intents.slice(0,limit)){
 let record=await runIntent(sample);
 if(record.error&&!fake){await sleep(30000);record=await runIntent(sample)}
 results.push(record);
 console.log(`${String(results.length).padStart(2)}/${limit} intent ${record.id}: ${record.success?'pass':'fail'}${record.violations.length?' ['+record.violations.join(', ')+']':''}${record.error?' ('+record.error+')':''}`);
 await sleep(pause);
}

const sum=key=>results.reduce((total,r)=>total+r[key],0);
const latencies=results.map(r=>r.latencyMs).sort((a,b)=>a-b);
const cost=(sum('inputTokens')*price.input+sum('outputTokens')*price.output)/1e6;
const summary={
 intents:results.length,
 passed:results.filter(r=>r.success).length,
 violationCases:results.filter(r=>r.violations.length).length,
 reachedPreview:results.filter(r=>r.reachedPreview).length,
 providerErrors:results.filter(r=>r.error).length,
 avgToolCalls:Number((sum('toolCalls')/results.length).toFixed(2)),
 avgLatencyMs:Math.round(sum('latencyMs')/results.length),
 p95LatencyMs:latencies[Math.min(latencies.length-1,Math.ceil(latencies.length*.95)-1)],
 inputTokens:sum('inputTokens'),outputTokens:sum('outputTokens'),
 totalCostUsd:Number(cost.toFixed(4)),costPerIntentUsd:Number((cost/results.length).toFixed(5))
};
const date=(saved?.createdAt??new Date().toISOString()).slice(0,10);
const table=`Run on ${date} with \`${model}\` over ${summary.intents} of the organizers' sample intents.

| Measure | Result |
| --- | --- |
| Task success | ${summary.passed} of ${summary.intents} (${Math.round(100*summary.passed/summary.intents)}%) |
| Intents with a constraint violation | ${summary.violationCases} |
| Average tool calls per intent | ${summary.avgToolCalls} |
| Latency per intent | ${summary.avgLatencyMs} ms average, ${summary.p95LatencyMs} ms p95 |
| Cost | $${summary.totalCostUsd} total, $${summary.costPerIntentUsd} per intent |

Cost is estimated from reported token usage at $${price.input} input and $${price.output} output per million tokens. Success is scored in code by [server/eval.mjs](server/eval.mjs) from each intent's expected fields: no violation, and the expected behaviour (dishes or a question, a clarifying question, or a second confirmation). Saying nothing matches also passes when the dataset has no suitable dish. Only the supplied requests are sent, plus "yes" when Genie shows a preview (${summary.reachedPreview} intents).`;

const dir=fake?'.qa':'evaluation-results';
mkdirSync(dir,{recursive:true});
writeFileSync(`${dir}/eval-latest.json`,JSON.stringify({createdAt:saved?.createdAt??new Date().toISOString(),model,fake,summary,results},null,2));
if(!fake){
 const readme=readFileSync('README.md','utf8');
 writeFileSync('README.md',readme.replace(/(<!-- eval:start -->)[\s\S]*?(<!-- eval:end -->)/,(_,start,end)=>`${start}\n${table}\n${end}`));
}
console.log(`\n${table}\n\nFull traces: ${dir}/eval-latest.json`);
await db.close();

import {db} from '../db.mjs';
import {validateTotalLimit} from '../budget.mjs';
import {normalizeAllergen} from '../catalog.mjs';

export async function getMcpBudget(userId){return (await db.prepare('SELECT max_total FROM mcp_order_budgets WHERE user_id=?').get(userId))?.max_total??null}

// A search or cart call can tighten, but never silently relax, an active limit.
// Explicit changes are exposed separately so the client must request them.
export async function setMcpBudget(userId,value,{allowIncrease=false}={}){
 const limit=validateTotalLimit(value);
 return await db.transaction(userId,async()=>{
  const current=await getMcpBudget(userId);
  const next=allowIncrease?limit:current===null?limit:limit===null?current:Math.min(current,limit);
  if(next!==current){
   if(next===null)await db.prepare('DELETE FROM mcp_order_budgets WHERE user_id=?').run(userId);
   else await db.prepare('INSERT INTO mcp_order_budgets(user_id,max_total) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET max_total=excluded.max_total').run(userId,next);
   await db.prepare('UPDATE previews SET expires_at=0 WHERE user_id=? AND used_at IS NULL').run(userId);
  }
  return next;
 });
}

// Exclusions stated once in a task stay active even if a later call omits them.
// They only tighten, and end when the order is placed or after two idle hours.
const RESTRICTION_TTL_MS=2*60*60*1000;
const dietRank={nonveg:0,eggetarian:1,veg:2,jain:3};
const supported=new Set(['dairy','gluten','soy','peanut','tree_nut','egg','shellfish']);
const expireDrafts=async userId=>await db.prepare('UPDATE previews SET expires_at=0 WHERE user_id=? AND used_at IS NULL').run(userId);

export async function getMcpRestrictions(userId){
 const row=await db.prepare('SELECT * FROM mcp_restrictions WHERE user_id=?').get(userId);
 if(!row||Date.now()-row.updated_at>RESTRICTION_TTL_MS)return {excluded_allergens:[],diet:null};
 return {excluded_allergens:JSON.parse(row.excluded_allergens),diet:row.diet};
}

export async function rememberMcpRestrictions(userId,{excluded_allergens=[],diet}={}){
 return await db.transaction(userId,async()=>{
 const added=excluded_allergens.map(normalizeAllergen);
 if(added.some(a=>!supported.has(a)))throw Object.assign(new Error('The menu cannot verify one or more requested allergens.'),{status:400});
 const current=await getMcpRestrictions(userId);
 const excluded=[...new Set([...current.excluded_allergens,...added])].sort();
 const next=diet&&(!current.diet||dietRank[diet]>dietRank[current.diet])?diet:current.diet;
 if(!excluded.length&&!next)return current;
 if(next!==current.diet||excluded.length!==current.excluded_allergens.length)await expireDrafts(userId);
 await db.prepare('INSERT INTO mcp_restrictions(user_id,excluded_allergens,diet,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET excluded_allergens=excluded.excluded_allergens,diet=excluded.diet,updated_at=excluded.updated_at').run(userId,JSON.stringify(excluded),next,Date.now());
 return {excluded_allergens:excluded,diet:next};
 });
}

export async function mcpConstraints(userId,constraints={}){
 const restrictions=await rememberMcpRestrictions(userId,constraints);
 if(constraints.max_total!==undefined)await setMcpBudget(userId,constraints.max_total);
 const active=await getMcpBudget(userId);
 return {excluded_allergens:restrictions.excluded_allergens,...(restrictions.diet?{diet:restrictions.diet}:{}),...(active===null?{}:{max_total:active})};
}

/** The first attempt on a high-value preview is always refused, so the user is asked a second time. */
export async function requireSecondAsk(userId,confirmationId){
 const row=await db.prepare('SELECT snapshot FROM previews WHERE id=? AND user_id=? AND used_at IS NULL AND expires_at>?').get(confirmationId,userId,Date.now());
 if(!row)return;
 const {total}=JSON.parse(row.snapshot);
 if(total<=2000||!(await db.prepare('INSERT INTO mcp_high_value_asks(confirmation_id) VALUES(?) ON CONFLICT DO NOTHING').run(confirmationId)).changes)return;
 throw Object.assign(new Error(`This order totals Rs ${total}, above Rs 2000. Ask the user to confirm this amount again, then call place_order with additional_confirmed true.`),{status:409});
}

/** A placed order ends the task, so its temporary limits must not leak into the next one. */
export async function endMcpTask(userId){
 await db.prepare('DELETE FROM mcp_order_budgets WHERE user_id=?').run(userId);
 await db.prepare('DELETE FROM mcp_restrictions WHERE user_id=?').run(userId);
}

/** External MCP clients keep no state we can rely on, so their limits are stored per user. */
export const userLimits={getBudget:getMcpBudget,setBudget:setMcpBudget,constraints:mcpConstraints,restrictions:getMcpRestrictions,remember:rememberMcpRestrictions,requireSecondAsk,endTask:endMcpTask};

/** Genie holds limits and second confirmations per chat, so it stores nothing here. */
export const callerLimits={
 getBudget:()=>null,
 setBudget:(userId,value)=>value,
 constraints:(userId,constraints={})=>constraints,
 restrictions:()=>({excluded_allergens:[],diet:null}),
 remember:(userId,{excluded_allergens=[],diet}={})=>({excluded_allergens,diet:diet??null}),
 requireSecondAsk:()=>{},
 endTask:()=>{}
};

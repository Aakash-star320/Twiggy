import {db} from '../db.mjs';
import {validateTotalLimit} from '../budget.mjs';

export function getMcpBudget(userId){return db.prepare('SELECT max_total FROM mcp_order_budgets WHERE user_id=?').get(userId)?.max_total??null}

// A search or cart call can tighten, but never silently relax, an active limit.
// Explicit changes are exposed separately so the client must request them.
export function setMcpBudget(userId,value,{allowIncrease=false}={}){
 const limit=validateTotalLimit(value);
 db.exec('BEGIN IMMEDIATE');try{
  const current=getMcpBudget(userId);
  const next=allowIncrease?limit:current===null?limit:limit===null?current:Math.min(current,limit);
  if(next!==current){
   if(next===null)db.prepare('DELETE FROM mcp_order_budgets WHERE user_id=?').run(userId);
   else db.prepare('INSERT INTO mcp_order_budgets(user_id,max_total) VALUES(?,?) ON CONFLICT(user_id) DO UPDATE SET max_total=excluded.max_total').run(userId,next);
   db.prepare('UPDATE previews SET expires_at=0 WHERE user_id=? AND used_at IS NULL').run(userId);
  }
  db.exec('COMMIT');return next;
 }catch(error){db.exec('ROLLBACK');throw error}
}

export function mcpConstraints(userId,constraints={}){
 if(constraints.max_total!==undefined)setMcpBudget(userId,constraints.max_total);
 const active=getMcpBudget(userId);
 return {...constraints,...(active===null?{}:{max_total:active})};
}

import {test} from 'node:test';
import assert from 'node:assert/strict';
import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
process.env.DATABASE_PATH=':memory:';
const {db,importDataset}=await import('./db.mjs');await importDataset();
const {evalToken,authenticate}=await import('./auth.mjs');
const {executeTool}=await import('./genie/tools.mjs');

test('Genie reaches commerce through the registered MCP tools without leaking per-user MCP limits',async t=>{
 const registered=[],register=McpServer.prototype.registerTool;
 t.mock.method(McpServer.prototype,'registerTool',function(name,config,handler){return register.call(this,name,config,async(...args)=>{registered.push(name);return handler(...args)})});
 const user=await authenticate((await evalToken({city:'Pune',diet:'veg',allergens:[],budget:500})).token);
 const dairy=await db.prepare("SELECT d.id FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id WHERE r.city='Pune' AND r.is_open=1 AND d.veg_type='veg' AND d.allergens LIKE '%dairy%' LIMIT 1").get();
 const chat=state=>({user,state,mode:'ordering'});
 await executeTool('search_dishes',{},chat({allergies:['dairy'],budget_max_total:1000}));
 await assert.rejects(executeTool('add_to_cart',{dish_id:dairy.id},chat({allergies:['dairy']})),/allergen/);
 const other=chat({});
 await executeTool('add_to_cart',{dish_id:dairy.id},other);
 await executeTool('preview_order',{},other);
 assert.deepEqual(registered,['search_dishes','add_to_cart','add_to_cart','preview_order']);
 for(const table of ['mcp_order_budgets','mcp_restrictions'])assert.equal((await db.prepare(`SELECT count(*) AS n FROM ${table}`).get()).n,0);
});

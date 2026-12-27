import {z} from 'zod';
import {normalizeAllergen} from '../catalog.mjs';
import {callMcpTool} from './mcp-client.mjs';
import {DELIVERY_FEE} from '../budget.mjs';
import {catalogDish,catalogRestaurant} from '../catalog-display.mjs';

const allowedAllergens=new Set(['dairy','gluten','soy','peanut','tree_nut','egg','shellfish']);
const empty=z.object({}).strict();
const id=z.string().min(1).max(80);
const search=z.object({q:z.string().max(120).optional(),dish_name:z.string().max(120).optional(),restaurant_name:z.string().max(120).optional(),restaurant_id:id.optional(),cuisine:z.string().max(80).optional(),veg_type:z.enum(['veg','egg','nonveg']).optional(),jain_friendly:z.boolean().optional(),open:z.boolean().optional(),spice_level:z.number().int().min(0).max(5).optional(),max_price:z.number().min(0).max(100000).optional(),max_total:z.number().min(0).max(1000000).optional(),quantity:z.number().int().min(1).max(99).optional(),max_prep_minutes:z.number().min(0).max(500).optional(),min_rating:z.number().min(0).max(5).optional(),min_restaurant_rating:z.number().min(0).max(5).optional(),max_eta:z.number().min(0).max(1000).optional(),sort:z.enum(['name','price_asc','price_desc','rating','rating_asc','restaurant_rating','restaurant_rating_asc','spice_desc','spice_asc','recommendation','prep_minutes','eta']).optional(),avoid_priority:z.enum(['avoid','sort']).optional(),reuse_previous:z.boolean().optional(),offset:z.number().int().min(0).max(10000).optional(),limit:z.number().int().min(1).max(10).optional()}).strict();
const restaurants=z.object({q:z.string().max(120).optional(),cuisine:z.string().max(80).optional(),open:z.boolean().optional(),min_restaurant_rating:z.number().min(0).max(5).optional(),sort:z.enum(['name','rating']).optional(),offset:z.number().int().min(0).max(10000).optional(),limit:z.number().int().min(1).max(10).optional()}).strict();
const definitions={
 set_constraints:{schema:z.object({max_total:z.number().min(0).max(1000000).optional(),allergies:z.array(z.string().min(1).max(60)).max(20).optional(),hard_allergens:z.array(z.string().min(1).max(60)).max(20).optional(),soft_avoid:z.array(z.string().min(1).max(60)).max(20).optional(),diet:z.enum(['veg','jain','eggetarian','nonveg']).optional()}).strict(),description:'Record an explicit final-order budget in max_total and allergies separately from firm exclusions and soft avoids for this conversation. Use allergies for an explicitly stated allergy; hard_allergens for firm non-allergy exclusions. Never guess unsupported ingredients.'},
 search_dishes:{schema:search,description:'Search actual dishes in backend order. dish_name matches text in the dish name; use it for a specific named dish, not a broad category. cuisine matches the restaurant cuisine label, not a dish category. For a dessert category request, search using cuisine=Desserts and omit dish_name; the Desserts label describes restaurants and may not include every dessert. If a search returns no results, reconsider an unnecessarily narrow dish_name while retaining the actual user restrictions. Use recommendation for suggestions, price_asc/price_desc for dish prices, rating/rating_asc for dish rating, restaurant_rating/restaurant_rating_asc for restaurant rating, spice_desc/spice_asc for spice, and eta for calculated delivery time. Set reuse_previous for follow-ups to retain filters and sort; pass the next offset for more or offset 0 to re-sort. avoid_priority=sort only if the user explicitly prioritizes the sort over a soft avoid. max_price is item price; max_total is the full cart limit including current subtotal, quantity, and delivery fee. Pass quantity for multiple units â‚¹30 for one item. ETA requires saved coordinates. Return up to three by default. Results have dataset IDs, listed allergens and ETA when available.'},
 search_restaurants:{schema:restaurants,description:'Search restaurants by name, cuisine, open status, rating, using the user city.'},
 get_menu:{schema:z.object({restaurant_id:id}).strict(),description:'Retrieve the restaurant menu using its exact restaurant ID.'},
 add_to_cart:{schema:z.object({dish_id:id,quantity:z.number().int().min(1).max(99).optional()}).strict(),description:'Add an identified actual dish to the cart. Hard restrictions, city, restaurant availability and single-restaurant policy are enforced.'},
 view_cart:{schema:empty,description:'Read current authoritative cart with final total, fees and issues.'},
 update_cart:{schema:z.object({dish_id:id,quantity:z.number().int().min(1).max(99)}).strict(),description:'Set the quantity of the identified dish already in the cart. Never guess an ambiguous reference.'},
 remove_from_cart:{schema:z.object({dish_id:id}).strict(),description:'Remove the identified dish already in the cart.'},
 preview_order:{schema:empty,description:'Create a real preview. Show all items, quantities, total and request explicit user confirmation before any order.'},
 place_order:{schema:empty,description:'Place the current preview only after the application has verified explicit confirmation in a subsequent turn.'},
 track_order:{schema:empty,description:'Get the real simulated status of the user-selected order.'},
 request_cancel:{schema:empty,description:'Ask the user to confirm cancellation of the selected order; this does not cancel it.'},
 cancel_order:{schema:empty,description:'Cancel only after the application has verified explicit confirmation in a subsequent turn.'}
};
const orderTools=['set_constraints','search_dishes','search_restaurants','get_menu','add_to_cart','view_cart','update_cart','remove_from_cart','preview_order','place_order'];
const helpTools=['track_order','request_cancel','cancel_order'];
const err=(message,status=400)=>Object.assign(new Error(message),{status});
function names(mode){if(mode==='ordering')return orderTools;if(mode==='order-help'||mode==='help')return helpTools;throw err('Unknown chat mode')}
export function toolDefinitions(mode){return names(mode).map(name=>{const item=definitions[name];const parameters=z.toJSONSchema(item.schema);delete parameters.$schema;return {type:'function',function:{name,description:item.description,parameters}}})}
function constraints(state){return {excluded_allergens:[...new Set([...(state.allergies??[]),...(state.hard?.excluded_allergens??[])])],diet:state.hard?.diet??null,...(state.budget_max_total==null?{}:{max_total:state.budget_max_total})}}
// MCP tool schemas omit unset fields rather than accepting null.
function mcpArgs(state){const {diet,...rest}=constraints(state);return {...rest,...(diet?{diet}:{})}}
function checkUnsupported(state){if(state.unsupportedRestrictions?.length)throw err(`I do not have enough information to check ${state.unsupportedRestrictions.join(', ')}. Please clarify or change the request.`,409)}
function asArray(value){return Array.isArray(value)?value:[]}
function initialized(state){if(!state||typeof state!=='object')throw err('Conversation state unavailable');state.budget_max_total??=null;state.allergies??=[];state.hard??={excluded_allergens:[]};state.hard.excluded_allergens??=[];state.avoid??=[];state.shown??=[];state.search??={};state.unsupportedRestrictions??=[];}
function recordShown(state,items,offset){state.shown=items.map(d=>d.id);state.search={...state.search,offset};}
function orderForAvoid(items,avoid){if(!avoid.length)return items;return items.map((item,index)=>({...item,avoid_count:asArray(item.allergens).filter(a=>avoid.includes(normalizeAllergen(a))).length,_order:index})).sort((a,b)=>a.avoid_count-b.avoid_count||a._order-b._order).map(({_order,...item})=>item)}
function summarizeDish(raw){const d=catalogDish(raw);return {id:d.id,name:d.name,restaurant:d.restaurant?.name,restaurant_id:d.restaurant_id,price:d.price,rating:d.rating,restaurant_rating:d.restaurant?.rating,eta_minutes:d.eta_minutes,spice_level:d.spice_level,allergens:d.allergens,veg_type:d.veg_type,jain_friendly:d.jain_friendly,...(d.estimated_total_if_added===undefined?{}:{estimated_total_if_added:d.estimated_total_if_added,estimated_quantity:d.estimated_quantity}),...(d.avoid_count===undefined?{}:{avoid_count:d.avoid_count})}}
async function dishSearch(args,user,state){
 const {reuse_previous,...supplied}=args;
 const effective=reuse_previous?{...state.search,...supplied}:supplied;
 if(effective.max_total!==undefined){if(state.budget_max_total===null||effective.max_total<state.budget_max_total)state.budget_max_total=effective.max_total;}
 if(state.budget_max_total!==null)effective.max_total=state.budget_max_total;
 const limit=effective.limit??3,offset=effective.offset??0;
 const query={...effective,limit,offset};
 query.exclude_allergens=constraints(state).excluded_allergens;
 if(state.hard?.diet)query.task_diet=state.hard.diet;
 query.avoid_allergens=state.avoid;
 const result=await callMcpTool(user,'search_dishes',query);
 const items=result.items.map(summarizeDish);state.search={...effective,limit};recordShown(state,items,offset);
 return {...result,items,delivery_fee:DELIVERY_FEE,disclaimer:'Prices are per item; estimated_total_if_added includes the existing cart, stated quantity and delivery. Allergens are menu listings, not safety guarantees.'};
}
export async function executeTool(name,args,ctx){
 const {user,state,mode}=ctx;if(!user?.id)throw err('Authentication required',401);initialized(state);
 if(!names(mode).includes(name)||!Object.hasOwn(definitions,name))throw err('This action is not available in this chat',403);
 const parsed=definitions[name].schema.safeParse(args??{});if(!parsed.success)throw err('Invalid tool arguments: '+parsed.error.issues.map(x=>x.message).join('; '));const a=parsed.data;
 switch(name){
 case 'set_constraints':{
  let changes=false;if(a.max_total!==undefined){if(state.budget_max_total!==null&&a.max_total>state.budget_max_total)throw err('The current budget remains active. The user must explicitly change it before it can be increased.',409);if(state.budget_max_total!==a.max_total){state.budget_max_total=a.max_total;changes=true}}for(const original of [...asArray(a.allergies),...asArray(a.hard_allergens),...asArray(a.soft_avoid)]){const n=normalizeAllergen(original);if(!allowedAllergens.has(n)){if(!state.unsupportedRestrictions.includes(original)){state.unsupportedRestrictions.push(original);changes=true}continue}
   const list=asArray(a.allergies).includes(original)?state.allergies:asArray(a.hard_allergens).includes(original)?state.hard.excluded_allergens:state.avoid;if(!list.includes(n)){list.push(n);changes=true}}
  if(a.diet&&state.hard.diet!==a.diet){const ranks={nonveg:0,eggetarian:1,veg:2,jain:3};if(!state.hard.diet||ranks[a.diet]>ranks[state.hard.diet]){state.hard.diet=a.diet;changes=true}else if(state.hard.diet!==a.diet)throw err('A previously requested diet remains active; ask the user to start a new ordering conversation to change it.',409)}
  if(changes){state.preview=null;state.confirmationStage=null;state.cancelPending=false}return {budget_max_total:state.budget_max_total,allergies:state.allergies,hard:state.hard,avoid:state.avoid,unsupportedRestrictions:state.unsupportedRestrictions,warning:state.unsupportedRestrictions.length?'Menu data cannot verify the unsupported items. Do not claim safety.':undefined};}
 case 'search_dishes':checkUnsupported(state);return await dishSearch(a,user,state);
 case 'search_restaurants':{const result=await callMcpTool(user,'search_restaurants',{...a,limit:a.limit??3,offset:a.offset??0});return {...result,items:result.items.map(catalogRestaurant)}}
 case 'get_menu':{checkUnsupported(state);const menu=await callMcpTool(user,'get_menu',{restaurant_id:a.restaurant_id});const blocked=constraints(state).excluded_allergens;const filtered=menu.items.filter(d=>Array.isArray(d.allergens)&&!d.allergens.some(x=>blocked.includes(normalizeAllergen(x)))).filter(d=>!state.hard.diet||state.hard.diet==='nonveg'||(state.hard.diet==='eggetarian'?d.veg_type!=='nonveg':d.veg_type==='veg'&&(state.hard.diet!=='jain'||d.jain_friendly)));const cart=await callMcpTool(user,'view_cart');const affordable=state.budget_max_total===null?filtered:filtered.filter(d=>(!cart.restaurant||cart.restaurant.id===d.restaurant_id)&&cart.subtotal+d.price+DELIVERY_FEE<=state.budget_max_total).map(d=>({...d,estimated_total_if_added:cart.subtotal+d.price+DELIVERY_FEE,estimated_quantity:1}));const sorted=orderForAvoid(affordable,state.avoid);const shown=sorted.slice(0,10).map(summarizeDish);recordShown(state,shown,0);const safeRestaurant=catalogRestaurant(menu.restaurant);return {restaurant:{id:safeRestaurant.id,name:safeRestaurant.name,city:safeRestaurant.city,cuisine:safeRestaurant.cuisine,is_open:safeRestaurant.is_open},items:shown,total:sorted.length};}
 case 'add_to_cart':{checkUnsupported(state);const result=await callMcpTool(user,'add_to_cart',{dish_id:a.dish_id,quantity:a.quantity??1,constraints:mcpArgs(state)});state.selectedDishId=a.dish_id;state.preview=null;state.confirmationStage=null;return result;}
 case 'view_cart':return await callMcpTool(user,'view_cart');
 case 'update_cart':{checkUnsupported(state);const result=await callMcpTool(user,'update_cart',{dish_id:a.dish_id,quantity:a.quantity,constraints:mcpArgs(state)});state.selectedDishId=a.dish_id;state.preview=null;state.confirmationStage=null;return result;}
 case 'remove_from_cart':{const result=await callMcpTool(user,'remove_from_cart',{dish_id:a.dish_id});state.selectedDishId=null;state.preview=null;state.confirmationStage=null;return result;}
 case 'preview_order':{checkUnsupported(state);const result=await callMcpTool(user,'preview_order',{constraints:mcpArgs(state)});state.preview={confirmationId:result.confirmationId,expiresAt:result.expiresAt,total:result.total,requiresAdditionalConfirmation:result.requiresAdditionalConfirmation,constraints:constraints(state)};return result;}
 case 'place_order':{checkUnsupported(state);if(!ctx.allowPlace||!state.preview)throw err('Show a current preview and wait for explicit user confirmation first.',409);if(state.completed)throw err('This ordering conversation is already complete.',409);if(JSON.stringify(state.preview.constraints)!==JSON.stringify(constraints(state)))throw err('Request restrictions changed; review the cart again.',409);const result=await callMcpTool(user,'place_order',{confirmation_id:state.preview.confirmationId,additional_confirmed:ctx.additionalConfirmed===true});state.preview=null;state.completed=true;state.orderId=result.id;return result;}
 case 'track_order':if(!state.orderId)throw err('Select an order first.',400);return await callMcpTool(user,'track_order',{order_id:state.orderId});
 case 'request_cancel':{if(!state.orderId)throw err('Select an order first.',400);const order=await callMcpTool(user,'track_order',{order_id:state.orderId});if(!['PLACED','ACCEPTED'].includes(order.status))throw err('This order can no longer be cancelled.',409);state.cancelPending=true;return {orderId:order.id,status:order.status,requiresConfirmation:true};}
 case 'cancel_order':{if(!ctx.allowCancel||!state.cancelPending)throw err('Ask for explicit confirmation before cancelling.',409);const order=await callMcpTool(user,'cancel_order',{order_id:state.orderId});state.cancelPending=false;return order;}
 }
}

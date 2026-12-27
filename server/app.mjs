import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import express from 'express';
import {genieRouter} from './genie/routes.mjs';
import {mcpRouter} from './mcp/routes.mjs';
import {initDb,importDataset,db} from './db.mjs';
import {register,login,evalToken,authenticate,logout,updateProfile} from './auth.mjs';
import {searchRestaurants,searchDishes,getMenu} from './catalog.mjs';
import {getCart,addItem,updateItem,clearCart,previewOrder,placeOrder,listOrders,getOrder,cancelOrder} from './commerce.mjs';
import {getConversation} from './genie/store.mjs';
import {normalizeAllergen} from './catalog.mjs';
import {validateTotalLimit} from './budget.mjs';
initDb();importDataset();
export const app=express();app.disable('x-powered-by');app.use(express.json({limit:'32kb'}));
const wrap=fn=>(req,res,next)=>{try{const result=fn(req,res);if(!res.headersSent)res.json(result)}catch(e){next(e)}};
const token=req=>req.headers.authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
const protectedRoute=(req,res,next)=>{req.user=authenticate(token(req));if(!req.user)return res.status(401).json({error:'Authentication required'});next()};
app.post('/api/eval/token',wrap(req=>evalToken(req.body)));app.post('/api/auth/signup',wrap(req=>register(req.body)));app.post('/api/auth/login',wrap(req=>login(req.body)));
const optionalUser=(req,res,next)=>{req.user=authenticate(token(req));next()};
app.use('/mcp',mcpRouter);
app.get('/api/restaurants',optionalUser,wrap(req=>searchRestaurants(req.query,req.user)));app.get('/api/dishes',optionalUser,wrap(req=>searchDishes(req.query,req.user)));app.get('/api/restaurants/:id/menu',optionalUser,wrap(req=>getMenu(req.params.id,req.user)));
app.use('/api',protectedRoute);app.use('/api/genie',genieRouter);app.post('/api/auth/logout',wrap(req=>{logout(token(req));return {ok:true}}));app.get('/api/auth/me',wrap(req=>req.user));app.get('/api/profile',wrap(req=>req.user));app.put('/api/profile',wrap(req=>updateProfile(req.user,req.body)));

const dietRank={nonveg:0,eggetarian:1,veg:2,jain:3};
const bad=(message,status=400)=>{throw Object.assign(new Error(message),{status})};
function conversationRestrictions(req){
 const id=req.get('X-Genie-Conversation-Id');if(!id)return null;
 const conversation=getConversation(req.user,id);if(conversation.mode!=='ordering')bad('An ordering conversation is required.',400);
 const state=conversation.state;if(state.unsupportedRestrictions.length)bad(`Menu data cannot verify ${state.unsupportedRestrictions.join(', ')}.`,409);
 return {excluded_allergens:[...new Set([...state.allergies,...state.hard.excluded_allergens].map(normalizeAllergen))],diet:state.hard.diet??null,...(state.budget_max_total===null?{}:{max_total:state.budget_max_total})};
}
function cartRestrictions(req){
 const saved=conversationRestrictions(req),given=req.body?.constraints??{};if(!saved)return given;
 if(!given||typeof given!=='object'||Array.isArray(given)||!Array.isArray(given.excluded_allergens??[]))bad('Invalid request restrictions');
 if(given.diet!=null&&!Object.hasOwn(dietRank,given.diet))bad('Invalid requested diet');
 const max=validateTotalLimit(given.max_total),diet=given.diet&&(!saved.diet||dietRank[given.diet]>dietRank[saved.diet])?given.diet:saved.diet;
 const totals=[saved.max_total,max].filter(n=>n!=null);
 return {excluded_allergens:[...saved.excluded_allergens,...(given.excluded_allergens??[])],diet,...(totals.length?{max_total:Math.min(...totals)}:{})};
}
function validateConversationPreview(req){
 const current=conversationRestrictions(req);if(!current)return;
 const row=db.prepare('SELECT snapshot FROM previews WHERE id=? AND user_id=?').get(req.body.confirmationId,req.user.id);if(!row)bad('Preview not found for this user',404);
 const stored=JSON.parse(row.snapshot).requestConstraints??{};
 const excluded=(stored.excluded_allergens??[]).map(normalizeAllergen);
 if(current.excluded_allergens.some(a=>!excluded.includes(a))||(current.diet&&(!stored.diet||dietRank[stored.diet]<dietRank[current.diet]))||(current.max_total!==undefined&&(stored.max_total===undefined||stored.max_total>current.max_total)))bad('Your conversation restrictions changed; review your cart again.',409);
}
app.get('/api/cart',wrap(req=>getCart(req.user)));app.post('/api/cart',wrap(req=>addItem(req.user,req.body.dishId,req.body.quantity??1,cartRestrictions(req))));app.patch('/api/cart/:dishId',wrap(req=>{const existing=getCart(req.user).items.find(i=>i.dishId===req.params.dishId);const decreasing=existing&&Number.isInteger(req.body.quantity)&&req.body.quantity<=existing.quantity;return updateItem(req.user,req.params.dishId,req.body.quantity,decreasing?{}:cartRestrictions(req))}));app.delete('/api/cart/:dishId',wrap(req=>updateItem(req.user,req.params.dishId,0)));app.delete('/api/cart',wrap(req=>clearCart(req.user)));
app.post('/api/preview',wrap(req=>previewOrder(req.user,cartRestrictions(req))));app.post('/api/orders',wrap(req=>{validateConversationPreview(req);return placeOrder(req.user,req.body.confirmationId,req.body.additionalConfirmed)}));app.get('/api/orders',wrap(req=>({items:listOrders(req.user)})));app.get('/api/orders/:id',wrap(req=>getOrder(req.user,req.params.id)));app.post('/api/orders/:id/cancel',wrap(req=>cancelOrder(req.user,req.params.id)));
// In production the same service serves the built website; in development Vite does.
const site=fileURLToPath(new URL('../dist',import.meta.url));
if(existsSync(site)){app.use(express.static(site));app.get(/^\/(?!api(\/|$)|mcp(\/|$)).*/,(req,res)=>res.sendFile('index.html',{root:site}))}
app.use((err,req,res,next)=>{const status=err.status||err.statusCode||500;if(status>=500)console.error(err);res.status(status).json({error:status<500?err.message:'Internal server error'})});

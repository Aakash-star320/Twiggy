import express from 'express';
import {genieRouter} from './genie/routes.mjs';
import {initDb,importDataset} from './db.mjs';
import {register,login,evalToken,authenticate,logout,updateProfile} from './auth.mjs';
import {searchRestaurants,searchDishes,getMenu} from './catalog.mjs';
import {getCart,addItem,updateItem,clearCart,previewOrder,placeOrder,listOrders,getOrder,cancelOrder} from './commerce.mjs';
initDb();importDataset();
export const app=express();app.disable('x-powered-by');app.use(express.json({limit:'32kb'}));
const wrap=fn=>(req,res,next)=>{try{const result=fn(req,res);if(!res.headersSent)res.json(result)}catch(e){next(e)}};
const token=req=>req.headers.authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
const protectedRoute=(req,res,next)=>{req.user=authenticate(token(req));if(!req.user)return res.status(401).json({error:'Authentication required'});next()};
app.post('/api/eval/token',wrap(req=>evalToken(req.body)));app.post('/api/auth/signup',wrap(req=>register(req.body)));app.post('/api/auth/login',wrap(req=>login(req.body)));
const optionalUser=(req,res,next)=>{req.user=authenticate(token(req));next()};
app.get('/api/restaurants',optionalUser,wrap(req=>searchRestaurants(req.query,req.user)));app.get('/api/dishes',optionalUser,wrap(req=>searchDishes(req.query,req.user)));app.get('/api/restaurants/:id/menu',optionalUser,wrap(req=>getMenu(req.params.id,req.user)));
app.use('/api',protectedRoute);app.use('/api/genie',genieRouter);app.post('/api/auth/logout',wrap(req=>{logout(token(req));return {ok:true}}));app.get('/api/auth/me',wrap(req=>req.user));app.get('/api/profile',wrap(req=>req.user));app.put('/api/profile',wrap(req=>updateProfile(req.user,req.body)));

app.get('/api/cart',wrap(req=>getCart(req.user)));app.post('/api/cart',wrap(req=>addItem(req.user,req.body.dishId,req.body.quantity??1)));app.patch('/api/cart/:dishId',wrap(req=>updateItem(req.user,req.params.dishId,req.body.quantity)));app.delete('/api/cart/:dishId',wrap(req=>updateItem(req.user,req.params.dishId,0)));app.delete('/api/cart',wrap(req=>clearCart(req.user)));
app.post('/api/preview',wrap(req=>previewOrder(req.user)));app.post('/api/orders',wrap(req=>placeOrder(req.user,req.body.confirmationId,req.body.additionalConfirmed)));app.get('/api/orders',wrap(req=>({items:listOrders(req.user)})));app.get('/api/orders/:id',wrap(req=>getOrder(req.user,req.params.id)));app.post('/api/orders/:id/cancel',wrap(req=>cancelOrder(req.user,req.params.id)));
app.use((err,req,res,next)=>{const status=err.status||err.statusCode||500;if(status>=500)console.error(err);res.status(status).json({error:status<500?err.message:'Internal server error'})});

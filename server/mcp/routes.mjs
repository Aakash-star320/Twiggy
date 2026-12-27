import {Router} from 'express';
import {StreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import {authenticate} from '../auth.mjs';
import {createMcpServer} from './tools.mjs';

export const mcpRouter=Router();
// Native clients omit Origin. Browser origins must be explicitly trusted by the operator.
mcpRouter.use(async (req,res,next)=>{
 const origin=req.get('origin');
 const allowed=(process.env.MCP_ALLOWED_ORIGINS||'').split(',').map(x=>x.trim()).filter(Boolean);
 if(origin&&!allowed.includes(origin))return res.status(403).json({error:'Origin not allowed'});
 if(origin){res.set('Access-Control-Allow-Origin',origin);res.set('Vary','Origin');res.set('Access-Control-Allow-Headers','Authorization, Content-Type, Accept, MCP-Protocol-Version');res.set('Access-Control-Allow-Methods','POST, GET, DELETE, OPTIONS')}
 if(req.method==='OPTIONS')return res.sendStatus(204);
 const token=req.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
 req.user=(await authenticate(token));
 if(!req.user){res.set('WWW-Authenticate','Bearer');return res.status(401).json({error:'Authentication required'})}
 res.set('Cache-Control','no-store');next();
});
mcpRouter.post('/',async(req,res)=>{
 const server=createMcpServer(req.user);
 const transport=new StreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true});
 res.on('close',()=>{void transport.close();void server.close()});
 try{await server.connect(transport);await transport.handleRequest(req,res,req.body)}
 catch{if(!res.headersSent)res.status(500).json({jsonrpc:'2.0',error:{code:-32603,message:'Internal server error'},id:null})}
});
mcpRouter.all('/',(req,res)=>res.set('Allow','POST, OPTIONS').status(405).send('Method not allowed'));

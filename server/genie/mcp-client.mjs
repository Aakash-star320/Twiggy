import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {InMemoryTransport} from '@modelcontextprotocol/sdk/inMemory.js';
import {createMcpServer} from '../mcp/tools.mjs';
import {callerLimits} from '../mcp/budget.mjs';

/** Call one Twiggy MCP tool as this user, over the MCP protocol inside this process. */
export async function callMcpTool(user,name,args={}){
 const server=createMcpServer(user,callerLimits),client=new Client({name:'twiggy-genie-web',version:'1.0.0'});
 const [clientSide,serverSide]=InMemoryTransport.createLinkedPair();
 await server.connect(serverSide);await client.connect(clientSide);
 try{
  const response=await client.callTool({name,arguments:args});
  if(response.isError)throw Object.assign(new Error(response.content?.[0]?.text||'The action could not be completed.'),{status:409});
  return response.structuredContent.result;
 }finally{await client.close();await server.close()}
}

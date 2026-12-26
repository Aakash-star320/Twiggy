const transient=status=>status===408||status===409||status===429||status>=500;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export class ProviderError extends Error {constructor(message,status=503){super(message);this.status=status}}
export async function groqCompletion(messages,tools,{fetchImpl=fetch,sleep=wait}={}){
 const key=process.env.GROQ_API_KEY;if(!key)throw new ProviderError('Genie is unavailable because GROQ_API_KEY is not configured.',503);
 let response;for(let attempt=0;attempt<3;attempt++){
  try{response=await fetchImpl('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{Authorization:`Bearer ${key}`,'Content-Type':'application/json'},body:JSON.stringify({model:process.env.GROQ_MODEL||'openai/gpt-oss-20b',messages,tools,tool_choice:'auto',stream:true,temperature:.2,stream_options:{include_usage:true}}),signal:AbortSignal.timeout(45000)});
   if(response.ok)break;if(!transient(response.status)||attempt===2){throw new ProviderError(response.status===401||response.status===403?'Genie credentials were rejected. Check the Groq API key.':'Genie is temporarily unavailable. Please try again.',response.status===401||response.status===403?503:502)}
   const seconds=Number(response.headers.get('retry-after'));await sleep(Number.isFinite(seconds)&&seconds>0?Math.min(seconds*1000,10000):Math.min(500*2**attempt,4000));
  }catch(e){if(e instanceof ProviderError)throw e;if(attempt===2)throw new ProviderError('Genie could not reach the AI service. Please try again.',503);await sleep(500*2**attempt)}
 }
 const reader=response.body?.getReader();if(!reader)throw new ProviderError('The AI service returned an empty response.',502);const decoder=new TextDecoder();let buffer='',content='',usage=null;const calls=new Map();
 function line(raw){if(!raw.startsWith('data:'))return;const data=raw.slice(5).trim();if(!data||data==='[DONE]')return;let json;try{json=JSON.parse(data)}catch{throw new ProviderError('The AI service returned an invalid response.',502)}if(json.usage)usage=json.usage;const delta=json.choices?.[0]?.delta;if(!delta)return;if(typeof delta.content==='string')content+=delta.content;for(const c of delta.tool_calls||[]){const old=calls.get(c.index)||{id:'',type:'function',function:{name:'',arguments:''}};old.id+=c.id||'';old.function.name+=c.function?.name||'';old.function.arguments+=c.function?.arguments||'';calls.set(c.index,old)}}
 try{while(true){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const lines=buffer.split(/\r?\n/);buffer=lines.pop()||'';for(const l of lines)line(l)}if(buffer)line(buffer)}catch(e){if(e instanceof ProviderError)throw e;throw new ProviderError('The AI response was interrupted. Please try again.',502)}
 return {content,toolCalls:[...calls.entries()].sort((a,b)=>a[0]-b[0]).map(([,v])=>v),usage};
}

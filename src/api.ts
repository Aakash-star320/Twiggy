export type User = {id:string;name:string;email:string|null;city:string;diet:string;allergens:string[];budget:number;address:string|null;lat:number|null;lng:number|null};
export type Dish = {id:string;restaurant_id:string;restaurant_name?:string;restaurant?:{id:string;name:string;city:string};name:string;veg_type:string;jain_friendly:boolean;allergens:string[]|null;price:number;prep_minutes:number;estimated_delivery_minutes?:number|null};
let token=sessionStorage.getItem('twiggy_token')||'';
let cartContextUser:string|null=null;
/** Apply active ordering-chat restrictions to direct cart and checkout actions. */
export function setCartContextUser(userId:string|null){cartContextUser=userId}
export function setToken(value:string){token=value;if(value)sessionStorage.setItem('twiggy_token',value);else sessionStorage.removeItem('twiggy_token')}
export function hasToken(){return !!token}
export async function request<T=any>(path:string,options:RequestInit={}):Promise<T>{const method=(options.method||'GET').toUpperCase();const contextual=method==='POST'&&(path==='/cart'||path==='/preview'||path==='/orders')||method==='PATCH'&&path.startsWith('/cart/');const conversation=cartContextUser&&contextual?sessionStorage.getItem(`twiggy_genie_${cartContextUser}_ordering_default`):null;const response=await fetch('/api'+path,{...options,headers:{...(options.body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:`Bearer ${token}`} : {}),...(conversation?{'X-Genie-Conversation-Id':conversation}:{}),...options.headers}});let result:any;try{result=await response.json()}catch{throw new Error(`Server returned an invalid response (${response.status}).`)}if(!response.ok)throw new Error(result.error||`Request failed (${response.status})`);return result as T}
export const post=(path:string,data?:unknown)=>request(path,{method:'POST',body:JSON.stringify(data??{})});
export const patch=(path:string,data:unknown)=>request(path,{method:'PATCH',body:JSON.stringify(data)});
export const put=(path:string,data:unknown)=>request(path,{method:'PUT',body:JSON.stringify(data)});
export const remove=(path:string)=>request(path,{method:'DELETE'});

/** Authenticated request for binary audio payloads, which request() cannot parse. */
export async function audioRequest(path:string,body:BodyInit,contentType:string,signal?:AbortSignal){const response=await fetch('/api'+path,{method:'POST',headers:{'Content-Type':contentType,...(token?{Authorization:`Bearer ${token}`}:{})},body,signal});if(!response.ok){let message=`Request failed (${response.status}).`;try{message=(await response.json()).error||message}catch{}throw new Error(message)}return response}

export type GenieEvent = {type:string;data:any};
/** Process incremental SSE frames without assuming network chunk boundaries. */
export async function streamGenie(path:string,body:unknown,onEvent:(event:GenieEvent)=>void,signal?:AbortSignal){
 const response=await fetch('/api'+path,{method:'POST',headers:{'Content-Type':'application/json',Accept:'text/event-stream',...(token?{Authorization:`Bearer ${token}`}:{})},body:JSON.stringify(body),signal});
 if(!response.ok){let message=`Request failed (${response.status}).`;try{const data=await response.json();message=data.error||message}catch{}throw new Error(message)}
 if(!response.body)throw new Error('The chat stream is unavailable.');
 const reader=response.body.getReader(),decoder=new TextDecoder();let pending='';
 const consume=(frame:string)=>{let type='message';const data:string[]=[];for(const line of frame.split(/\r?\n/)){if(line.startsWith('event:'))type=line.slice(6).trim();else if(line.startsWith('data:'))data.push(line.slice(5).trimStart())}if(!data.length)return;const raw=data.join('\n');try{onEvent({type,data:JSON.parse(raw)})}catch{onEvent({type,data:{message:raw}})}};
 try{while(true){const {value,done}=await reader.read();pending+=decoder.decode(value,{stream:!done});let match:RegExpExecArray|null;while((match=/\r?\n\r?\n/.exec(pending))){consume(pending.slice(0,match.index));pending=pending.slice(match.index+match[0].length)}if(done)break}if(pending.trim())consume(pending)}finally{reader.releaseLock()}
}

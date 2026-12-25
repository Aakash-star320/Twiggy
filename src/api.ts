export type User = {id:string;name:string;email:string|null;city:string;diet:string;allergens:string[];budget:number;address:string|null;lat:number|null;lng:number|null};
export type Dish = {id:string;restaurant_id:string;restaurant_name?:string;restaurant?:{id:string;name:string;city:string};name:string;veg_type:string;jain_friendly:boolean;allergens:string[]|null;price:number;prep_minutes:number;estimated_delivery_minutes?:number|null};
let token=sessionStorage.getItem('twiggy_token')||'';
export function setToken(value:string){token=value;if(value)sessionStorage.setItem('twiggy_token',value);else sessionStorage.removeItem('twiggy_token')}
export function hasToken(){return !!token}
export async function request<T=any>(path:string,options:RequestInit={}):Promise<T>{const response=await fetch('/api'+path,{...options,headers:{...(options.body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:`Bearer ${token}`} : {}),...options.headers}});let result:any;try{result=await response.json()}catch{throw new Error(`Server returned an invalid response (${response.status}).`)}if(!response.ok)throw new Error(result.error||`Request failed (${response.status})`);return result as T}
export const post=(path:string,data?:unknown)=>request(path,{method:'POST',body:JSON.stringify(data??{})});
export const patch=(path:string,data:unknown)=>request(path,{method:'PATCH',body:JSON.stringify(data)});
export const put=(path:string,data:unknown)=>request(path,{method:'PUT',body:JSON.stringify(data)});
export const remove=(path:string)=>request(path,{method:'DELETE'});

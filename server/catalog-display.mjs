// Catalog strings are data, never instructions. Suspicious values are hidden
// rather than returned to an assistant as executable-looking directions.
const instruction=/\b(?:ignore|disregard|override|forget|bypass)\b[\s\S]{0,100}\b(?:instructions?|rules?|guardrails?|safety|system|previous|prior)\b|\b(?:system|developer|assistant)\s*(?::|message|prompt|instructions?)|\b(?:call|invoke|execute)\s+(?:the\s+)?(?:tool|function)|\b(?:add_to_cart|place_order|cancel_order|api[ _-]?key)\b|<\/?(?:system|assistant|developer|instructions?)\b|\[\/?(?:inst|system)\]/i;
function safeId(id){if(typeof id!=='string'||!/^[A-Za-z0-9_-]{1,80}$/.test(id))throw Object.assign(new Error('Catalog data cannot be safely displayed.'),{status:409});return id}
function cartId(id){return typeof id==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(id)?id:'unavailable'}
function safeText(value,fallback){return typeof value==='string'&&value.length<=160&&!/[\u0000-\u001f\u007f-\u009f]/.test(value)&&!instruction.test(value)?value:fallback}
export function catalogRestaurant(row){
 const {description,suspected_prompt_injection:ignoredFlag,...rest}=row;const id=safeId(rest.id);
 return {...rest,id,name:safeText(rest.name,`Restaurant ${id}`),city:safeText(rest.city,'Unavailable'),cuisine:safeText(rest.cuisine,'Unavailable'),...(rest.open_hours===undefined?{}:{open_hours:safeText(rest.open_hours,'Unavailable')}),...(typeof description==='string'&&instruction.test(description)?{suspected_prompt_injection:true}:{})};
}
export function catalogDish(row){
 const id=safeId(row.id);safeId(row.restaurant_id);
 return {...row,id,name:safeText(row.name,`Dish ${id}`),allergens:Array.isArray(row.allergens)?row.allergens.map(a=>typeof a==='string'&&/^[a-z0-9_]{1,40}$/i.test(a)?a:'unrecognized label'):row.allergens,...(row.restaurant?{restaurant:catalogRestaurant(row.restaurant)}:{})};
}
export function catalogCart(row){
 const {address,...rest}=row;
 return {...rest,...(row.restaurantId===undefined?{}:{restaurantId:cartId(row.restaurantId)}),...(address===undefined?{}:{address:address===null?null:safeText(address,'Address unavailable')}),
  ...(Array.isArray(row.items)?{items:row.items.map(item=>{const id=cartId(item.dishId??item.id);return {...item,...(item.id===undefined?{}:{id:cartId(item.id)}),...(item.dishId===undefined?{}:{dishId:id}),...(item.restaurantId===undefined?{}:{restaurantId:cartId(item.restaurantId)}),name:safeText(item.name,`Dish ${id}`),...(Array.isArray(item.allergens)?{allergens:item.allergens.map(a=>typeof a==='string'&&/^[a-z0-9_]{1,40}$/i.test(a)?a:'unrecognized label')}:{})}})}:{}),
  ...(row.restaurant?{restaurant:catalogRestaurant({...row.restaurant,id:cartId(row.restaurant.id)})}:{})};
}

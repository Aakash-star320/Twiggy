// Amounts are in rupees. A nonempty simulated order has one delivery fee.
export const DELIVERY_FEE=30;

export function validateTotalLimit(value){
 if(value===undefined||value===null)return null;
 if(typeof value!=='number'||!Number.isFinite(value)||value<0||value>1000000)throw Object.assign(new Error('Invalid max_total'),{status:400});
 return value;
}

export function estimatedTotal(subtotal,itemPrice,quantity=1){
 return subtotal+itemPrice*quantity+DELIVERY_FEE;
}

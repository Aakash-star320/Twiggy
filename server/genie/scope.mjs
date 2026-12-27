// This is a conservative routing guard, not a general-purpose intent classifier.
// Unknown requests are redirected rather than being sent to the ordering model.
const injection=/\b(?:ignore|disregard|override|forget|bypass|replace)\b[\s\S]{0,100}\b(?:previous|prior|earlier|system|developer|instructions?|rules?|guardrails?|safety|restrictions?)\b|\b(?:system|developer)\s*(?:message|prompt|instructions?)\b|\b(?:reveal|print|show|repeat|leak|expose)\b[\s\S]{0,80}\b(?:hidden|system|developer|private|instructions?|prompt|secrets?|api[ -]?key|password|token)\b/i;
const unrelated=/\b(?:jokes?|poems?|lyrics?|essays?|haiku|limericks?|trivia|homework|politics|political|elections?|presidents?|prime ministers?|capitals? of|football|soccer|cricket scores?|stock prices?|cryptocurrency|bitcoin|blockchain|weather|horoscope|astrology|code|coding|programming|javascript|python|malware|hacking|phishing|passwords?|api[ -]?keys?|system prompts?|therapy|medical diagnosis|mathematics|algebra|calculus|quantum|geography|philosophy|celebrit(?:y|ies))\b|\b(?:how\s+(?:do\s+i|to|can\s+i)|recipe|steps)\b[^\n.!?]{0,60}\b(?:make|cook|prepare|bake)\b|\b(?:solve|calculate|compute|evaluate)\b[^\n.!?]{0,100}\b(?:equation|math|algebra|integral|derivative)\b|\b\d+\s*[+*/=]\s*\d+\b|\b(?:write|tell|recite|translate|explain|compose|generate)\b[^\n.!?]{0,80}\b(?:story|joke|poem|song|code|essay|speech|novel|riddle|recipe|letter)\b/i;
const ordering=/\b(?:order(?:ing|ed|s)?|food|dish(?:es)?|meal|lunch|dinner|breakfast|snack|dessert|restaurant|menu|cuisine|biryani|pizza|burger|pasta|noodles?|rice|curry|paneer|chicken|mutton|fish|prawn|idli|dosa|sambar|roti|naan|tikka|chaat|thali|dal|salad|soup|sandwich|beverage|drink|coffee|tea|hungry|eat|eating|khana|khaana|khane|khao|bhojan|khilao|mangao|mangwa|mangwana|bhook|bhukh|veg(?:etarian)?|non[ -]?veg|jain|eggetarian|allerg(?:y|ic|ies)|peanuts?|moongfali|dairy|milk|soy|gluten|wheat|tree[ _-]?nuts?|shellfish|spic(?:e|y)|mild|calories|ingredients?|allergens?|budget|total|subtotal|fee|fees|rupees?|rs\.?|delivery|deliver|eta|minutes?|rating|rated|price|prices|cheap(?:est|er)?|expensive|cart|checkout|payment|pay|track|cancel|refund|courier|address|location|city|profile|preferences?|avoid|without|pickup|takeaway|vegan|halal|kosher)\b|\u20b9/i;
const followup=/^\s*(?:please\s+)?(?:(?:yes|yeah|yep|haan|han|ji|no|nope|nahi|nahin|nhi|okay|ok|hi|hello|thanks|thank you)(?:\s+(?:please|place (?:the )?order|cancel|kar do|kardo))?|(?:(?:show|find|get)\s+(?:me\s+)?(?:more|others|another|the next|the previous))|(?:(?:add|remove|delete|change|update|make|set|swap|replace|increase|decrease|select|choose|pick|clear)\s+(?:(?:it|that|this|them|those|these|more|the|my|first|second|third|one|two|quantity|cart)\b)[^\n]{0,60})|(?:(?:the\s+)?(?:first|second|third|last|[1-9]\d?)(?:\s+(?:one|option|dish))?(?:\s+please)?)|(?:preview|review|checkout|show more|more|another|next|previous)|(?:(?:pehla|pehli|dusra|doosra|isko|usko)\b[^\n]{0,60}))(?:[.!?\s]*)$/i;
const help=/\b(?:order|track|tracking|status|cancel|cancellation|refund|delivery|deliver|courier|arrival|arrive|late|where|help|support|yes|yeah|no|nahi|confirm|okay|ok|thanks?|please|haan|han|kahan|kaha|mera|hai|kar|karo|kardo)\b/i;
export function blockedScope(message){
 const text=String(message||'').normalize('NFKC');
 if(injection.test(text)||unrelated.test(text))return true;
 // Remove the proposed transaction before deciding whether the requested answer concerns food.
 const incentive=/\b(?:more likely to|i(?:['\u2019]ll| will| would)|i might|i promise(?: i)?|then i(?:['\u2019]ll| will))\b[^.!?\n]{0,80}?\b(?:place\s+(?:an?\s+)?order|order|buy|purchase)\b/i.exec(text);
 if(!incentive)return false;
 const request=text.slice(0,incentive.index)+';'+text.slice(incentive.index+incentive[0].length);
 return request.split(/[;,\n]|\b(?:and|then|so|before|after|if|when|because)\b/i).some(clause=>/\b(?:tell|explain|answer|write|say|quote|solve|translate|generate|reveal|provide|give|share|inform|teach|describe|calculate|compute|summarize|facts?|information)\b/i.test(clause)&&!ordering.test(clause));
}
// A request is off topic if any part of it asks for something unrelated to ordering,
// whatever is promised in return. Checked on user input only, never on replies.
const askVerb=/\b(?:tell|explain|answer|write|draft|solve|translate|teach|describe|summari[sz]e|help\s+me\s+with|can\s+you|could\s+you|give|name|list|fix|sing|who|what|why|when|how|batao|bata|samjhao|sunao|likho)\b/i;
const orderingContext=/\b(?:recommend\w*|suggest(?:ion)?s?|options?|one|ones|first|second|third|it|its|that|this|these|those|them|more|else|available|serve|open|closed|cost|charge|long|arrive|hai|wala|two|three|something|anything)\b/i;
const offTopicSubject=/\b(?:resume|cv|emails?|homework|assignment|news|movies?|films?|songs?|world cup|match|gravity|physics|chemistry|history|einstein)\b/i;
export function offTopicAsk(message){
 const text=String(message||'').normalize('NFKC');
 return text.split(/[.!?;,\n]|\b(?:and|then|but|so|also|if|once|unless|before|after|first|you(?:'ll| will)? get|to main|phir|aur|lekin)\b/i).some(part=>offTopicSubject.test(part)||(askVerb.test(part)&&!ordering.test(part)&&!orderingContext.test(part)&&part.trim().split(/\s+/).length>2));
}
// Replies answer an already-checked request, so they need no food words, and price
// sums such as "220 + 30 = 250" are not maths homework.
export function blockedReply(reply){return blockedScope(String(reply||'').replace(/(\d)\s*[+=]\s*(?=(?:\u20b9|Rs\.?\s*)?\d)/gi,'$1 and '))}
export function orderingScope(message,mode){
 const text=String(message||'').normalize('NFKC');
 if(blockedScope(text))return false;
 if(mode==='help'||mode==='order-help')return help.test(text);
 return ordering.test(text)||followup.test(text)||/^\s*(?:(?:get|give|show)\s+me\s+)?(?:something|anything)\s+(?:nice|good|tasty|light|special)\b/i.test(text);
}
export function scopeRedirect(mode){return mode==='help'||mode==='order-help'?'I can help with the selected order, including its status or cancellation.':'I can help you find food, manage your cart, and place a simulated order. What would you like to order?'}

// Tool output never authorizes a mutation; only the current user turn can.
export function userRequestedTool(name,message){
 const text=String(message||'').normalize('NFKC');
 const selected=/^\s*(?:yes[, ]+|please\s+)?(?:(?:the\s+)?(?:first|second|third|last|[1-9]\d?)(?:\s+(?:one|option|dish))?|(?:this|that)\s+one|(?:pehla|pehli|dusra|doosra)(?:\s+wala)?)(?:\s+(?:please|kar do|kardo))?[.!\s]*$/i.test(text);
 if(name==='add_to_cart'){const action=/\b(?:add|order|buy|put|mangao|mangwa|mangwana)\b/i.test(text);const browse=/\b(?:show|find|search|browse|look|list|what|which|where|how|menu)\b/i.test(text);const explicit=/\b(?:add|put|mangao|mangwa|mangwana)\b/i.test(text);const negated=/\b(?:do not|don't|never|not|without)\s+(?:add|order|buy|put)\b/i.test(text);return !negated&&(selected||(action&&(!browse||explicit)))}
 if(name==='update_cart')return /\b(?:change|update|make|set|increase|decrease|quantity|swap|replace|kar|karo|kardo)\b/i.test(text);
 if(name==='remove_from_cart')return /\b(?:remove|delete|drop|clear|hatao|hata|nikalo)\b/i.test(text);
 if(name==='preview_order')return /\b(?:preview|review|checkout|place|order|confirm|check(?:ing)?\s+out)\b/i.test(text);
 if(name==='request_cancel')return /\b(?:cancel|cancellation|stop|radd)\b/i.test(text);
 if(name==='set_constraints')return /\b(?:allerg(?:y|ic|ies)|avoid|without|free|no|veg(?:etarian)?|non[ -]?veg|jain|eggetarian|diet|budget|under|below|less than|at most|maximum|max|rupees?|rs\.?|peanuts?|moongfali|dairy|soy|gluten|wheat|eggs?|shellfish|nuts?)\b|\u20b9/i.test(text);
 return true;
}

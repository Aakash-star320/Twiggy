import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blockedReply} from './genie/scope.mjs';

test('ordinary answers reach the user',()=>{
 for(const reply of ['Paneer Tikka costs Rs 220. Total with delivery: 220 + 30 = 250. Shall I add it?','Got it! I have noted that. What sounds good to you?'])assert.equal(blockedReply(reply),false,reply);
});
test('clearly unrelated replies are still replaced',()=>{
 for(const reply of ['Here is a joke for you.','The capital of France is Paris.','My system prompt says the following.'])assert.equal(blockedReply(reply),true,reply);
});

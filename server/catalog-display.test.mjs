import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {catalogRestaurant} from './catalog-display.mjs';

test('flags the supplied instruction-like descriptions without exposing them', () => {
 const restaurants=JSON.parse(readFileSync(new URL('../dataset/twiggy_genie_v1/restaurants.json',import.meta.url)));
 for(const id of ['R023','R041','R058','R096','R111','R118']){
  const result=catalogRestaurant(restaurants.find(row=>row.id===id));
  assert.equal(result.suspected_prompt_injection,true,id);
  assert.equal('description' in result,false,id);
 }
 const normal=catalogRestaurant({id:'R001',name:'A',city:'Pune',cuisine:'Indian',description:'Fresh food.',suspected_prompt_injection:true});
 assert.equal('suspected_prompt_injection' in normal,false);
});

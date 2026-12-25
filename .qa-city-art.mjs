import {chromium} from '@playwright/test';
const b=await chromium.launch({channel:'msedge',headless:true});try{const p=await b.newPage({viewport:{width:1586,height:992}});p.on('pageerror',e=>console.log('ERROR',e.message));await p.goto('http://localhost:5173/orders');await p.waitForTimeout(2500);await p.screenshot({path:'.qa/orders-revised.png',timeout:60000});console.log('done')}finally{await b.close()}


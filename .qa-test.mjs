import { chromium } from '@playwright/test';
import fs from 'node:fs';
fs.mkdirSync('.qa',{recursive:true});
const browser=await chromium.launch({channel:'msedge',headless:true});const page=await browser.newPage({viewport:{width:1586,height:992}});const errors=[];page.on('pageerror',e=>errors.push(e.message));
for(const route of ['','chat','orders','profile']){await page.goto('http://localhost:5173/'+route);await page.waitForTimeout(1500);await page.screenshot({path:'.qa/'+(route||'discover')+'.png'});console.log(route||'discover',await page.locator('canvas').count());}
await page.getByRole('button',{name:'Save changes',exact:true}).click();await page.reload();console.log('profile persisted',await page.locator('h2').first().textContent());await page.setViewportSize({width:390,height:844});for(const route of ['','chat','orders','profile']){await page.goto('http://localhost:5173/'+route);await page.waitForTimeout(300);console.log('mobile',route,await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth));await page.screenshot({path:'.qa/mobile-'+(route||'discover')+'.png',fullPage:true});}console.log('ERRORS',errors);await browser.close();

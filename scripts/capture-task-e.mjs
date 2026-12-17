import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
const out='.audit/task-e'; await mkdir(out,{recursive:true}); const browser=await chromium.launch({headless:true}); let count=0
const cases=[]
for(const accent of ['forest','clay','indigo']) for(const theme of ['light','dark']) for(const width of [1366,360]) for(const route of ['team','schedule']) cases.push({accent,theme,width,route})
for(const theme of ['light','dark']) cases.push({accent:'forest',theme,width:1366,route:'display'})
for(const accent of ['ocean','mulberry']) for(const route of ['team','schedule']) cases.push({accent,theme:'dark',width:1366,route})
for(const c of cases){const ctx=await browser.newContext({viewport:{width:c.width,height:900}}); await ctx.addInitScript(p=>{localStorage.setItem('sundayed:display-theme',p.theme);localStorage.setItem('sundayed:display-size','standard');localStorage.setItem('sundayed:display-accent',p.accent);localStorage.setItem('sundayed:display-density','comfortable')},c);const page=await ctx.newPage();await page.goto('http://127.0.0.1:5173/sundayed/#/schedule');await page.getByRole('button',{name:/DEMO DATA/}).waitFor();const b=page.getByRole('button',{name:/DEMO DATA/});await b.click();await page.getByRole('button',{name:'Admin',exact:true}).click();if(c.route==='display'){await page.getByRole('button',{name:'Display'}).click()}else await page.goto(`http://127.0.0.1:5173/sundayed/#/${c.route}`);await page.screenshot({path:`${out}/${c.route}-${c.theme}-${c.accent}-${c.width}.png`});count++;await ctx.close()}
await browser.close();console.log(`Captured ${count}`)

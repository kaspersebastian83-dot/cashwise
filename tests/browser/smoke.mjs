// Opens the real page with a made-up budget on a phone-sized screen and walks through the main paths.
// Run with `npm run test:browser`. It needs Playwright; the calculations are tested by `node --test`.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {sample,NOW} from './sample.mjs';
const {chromium,devices}=createRequire(import.meta.url)('playwright');

const ROOT=fileURLToPath(new URL('../../',import.meta.url));
// What the server answers instead of a file, to publish a new version while a test runs
const changed={};
const TYPES={html:'text/html',js:'text/javascript',json:'application/json',webmanifest:'application/manifest+json',png:'image/png',svg:'image/svg+xml'};
const server=createServer(async(q,r)=>{
  const path=new URL(q.url,'http://x').pathname.replace(/\/$/,'/index.html');
  try{const body=changed[path.slice(1)]??await readFile(ROOT+path.slice(1));r.writeHead(200,{'content-type':TYPES[path.split('.').pop()]||'application/octet-stream','cache-control':'no-cache'});r.end(body)}
  catch{r.writeHead(404);r.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const URL_=`http://127.0.0.1:${server.address().port}/`;
const browser=await chromium.launch();
const problems=[];
async function open(device,{data=sample(),locale='de-DE',hash='',lang='en',now=NOW,workers='block',tour=false,evening=false}={}){
  const context=await browser.newContext({...device,locale,timezoneId:'Europe/Berlin',serviceWorkers:workers,acceptDownloads:true});
  const page=await context.newPage();
  await page.clock.install({time:new Date(now)});
  page.on('pageerror',e=>problems.push('Error on the page: '+e.message));
  page.on('console',m=>{if(m.type()==='error')problems.push('Console: '+m.text())});
  await page.addInitScript(l=>{if(!localStorage.getItem('cashwise:lang'))localStorage.setItem('cashwise:lang',l)},lang);
  // The first tour and the evening check-in open by themselves; only their own tests want that
  if(!evening)await page.addInitScript(()=>{if(!localStorage.getItem('cashwise:checkin-from'))localStorage.setItem('cashwise:checkin-from','never')});
  if(!tour)await page.addInitScript(()=>localStorage.setItem('cashwise:tour','seen'));
  if(data)await page.addInitScript(d=>{if(!localStorage.getItem('cashwise:data:v1'))localStorage.setItem('cashwise:data:v1',d)},JSON.stringify(data));
  await page.goto(URL_+hash);await page.waitForSelector(data?'#envs .env':'#rows input');
  return page}
const settle=async page=>{await page.clock.runFor(1200);await page.waitForTimeout(350)};
const stored=page=>page.evaluate(()=>JSON.parse(localStorage.getItem('cashwise:data:v1')));
const steps=[];
const step=(name,fn)=>steps.push([name,fn]);
const phone=devices['iPhone 13'];

step('the first screen of a phone shows the total and the first envelopes',async()=>{
  const page=await open(phone);await settle(page);
  assert.equal(await page.locator('#total number-flow').evaluate(e=>e.value),473.44);
  assert.match(await page.textContent('#sub'),/31\s€ a day/);
  const box=await page.locator('#envs .env .left').first().boundingBox();
  assert.ok(box.y+box.height<page.viewportSize().height,'the first envelope shows what is left without scrolling');
  assert.equal(await page.isVisible('#facts'),false);assert.equal(await page.isVisible('#newcost'),false);
  await page.click('#more');
  assert.equal(await page.isVisible('#facts'),true);assert.equal(await page.isVisible('#newcost'),true);
  await page.context().close()});

step('a purchase comes out of its envelope and can be undone',async()=>{
  const page=await open(phone);
  await page.locator('#envs .tap').first().click();await page.fill('#bamt','37,80');await page.click('#bgo');await settle(page);
  assert.match(await page.locator('#envs .tap').first().getAttribute('aria-label'),/140,63/);
  await page.click('#tundo');await settle(page);
  assert.match(await page.locator('#envs .tap').first().getAttribute('aria-label'),/178,43/);
  await page.context().close()});

step('the money of an envelope comes out while the purchase window is open, and goes back in',async()=>{
  const page=await open(phone);await settle(page);
  const first=page.locator('#envs .env').first(),keys=s=>page.locator(s+' i[data-key]').evaluateAll(l=>l.map(i=>i.dataset.key.split('-')[0]/100).sort((a,b)=>b-a));
  const rest=()=>page.waitForFunction(()=>!document.querySelector('.env .purse,.money.away'));
  const before=await keys('#envs .env:first-child .money');assert.deepEqual(before.slice(0,4),[100,50,20,5]);
  await first.locator('.tap').click();
  assert.equal(await page.evaluate(()=>document.activeElement.id),'bamt','the keyboard opens at once');
  assert.deepEqual(await keys('#dbuy .purse'),before);assert.equal(await first.locator('.money.away').count(),1);
  // The window holds what would be left, and Cancel puts everything back
  await page.fill('#bamt','100');await page.waitForTimeout(700);
  assert.deepEqual(await keys('#dbuy .purse'),before.slice(1));
  await page.click('#dbuy [data-x]');assert.deepEqual(await keys('.env .purse'),before);await rest();
  assert.deepEqual(await keys('#envs .env:first-child .money'),before);
  // Opened again before the money is back, and closed with Escape
  await first.locator('.tap').click();await page.keyboard.press('Escape');await first.locator('.tap').click();
  assert.equal(await page.locator('.purse').count(),1);
  await page.fill('#bamt','100');await page.click('#bgo');
  assert.deepEqual(await keys('.env .purse'),before.slice(1),'only what is left goes back');await rest();
  // With the keyboard open there is room for both, and nothing scrolls
  await page.locator('#log').click();await page.setViewportSize({width:390,height:460});await page.fill('#bamt','37,80');await page.waitForTimeout(400);
  const fit=await page.evaluate(()=>{const f=document.querySelector('#fbuy');return[f.scrollHeight-f.clientHeight,document.querySelector('#cash').style.height,parseFloat(document.querySelector('#dbuy').style.getPropertyValue('--peek'))]});
  assert.equal(fit[0],0);assert.ok(parseFloat(fit[1])>=55,fit[1]);assert.ok(fit[2]>=25);
  // Another envelope brings its own money
  await page.selectOption('#bcat','transport');await page.fill('#bamt','');assert.deepEqual(await keys('#dbuy .purse'),[20,20,1]);
  assert.equal(await page.locator('.money.away').count(),1);
  await page.click('#dbuy [data-x]');await rest();
  // Without motion the money is simply there, and simply back
  await page.emulateMedia({reducedMotion:'reduce'});await first.locator('.tap').click();
  assert.ok((await keys('#dbuy .purse')).length);await page.click('#dbuy [data-x]');assert.equal(await page.locator('.purse,.money.away').count(),0);
  await page.context().close()});

step('a closed envelope leaves the month on screen and keeps its past',async()=>{
  const page=await open(phone);
  const fun=page.locator('#envs .env',{hasText:'Fun'});
  // Fun has a purchase in February, so it is closed from March
  await page.click('#next');await settle(page);
  assert.equal(await fun.count(),1);
  await fun.locator('.edit:not(.move)').click();await page.click('#eshut');await settle(page);
  assert.equal(await fun.count(),0,'gone from March');
  let data=await stored(page);
  assert.equal(data.envelopes.fun.closed,'2027-03');
  assert.equal(Object.values(data.purchases).filter(p=>p.cat==='fun'&&!p.gone).length,2,'its purchases stay');
  assert.deepEqual(data.settings['recurring:gym'].terms['2027-03'],{cat:'fun',cents:0},'its recurring cost stops');
  await page.click('#prev');await settle(page);
  assert.equal(await fun.count(),1,'still there in February');
  assert.match(await fun.locator('.tap').getAttribute('aria-label'),/56,00/);
  await fun.locator('.edit:not(.move)').click();
  assert.equal(await page.textContent('#eshut'),'Reopen');
  await page.click('#eshut');await settle(page);
  data=await stored(page);assert.equal('closed' in data.envelopes.fun,false);
  await page.context().close()});

step('the month in review opens and adds up',async()=>{
  const page=await open(phone);
  await page.click('#more');await page.click('#look');await settle(page);
  assert.match(await page.textContent('#rtotal'),/1\.666,56/);
  // The statement ends with what the card shows
  assert.match(await page.locator('#rposts .twice').last().textContent(),/Closing balance473,44\+$/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.evaluate(()=>document.fonts.ready);
  assert.equal(await page.evaluate(()=>document.fonts.check('13px "Courier Prime"')),true,'the typewriter face is there');
  await page.context().close()});

step('the statement keeps the sign when more was refunded than bought',async()=>{
  const data=sample();data.purchases.back={cat:'clothes',cents:-8000,what:'Shoes returned',date:'2027-02-14',month:'2027-02',at:1,t:1};
  const page=await open(phone,{data});await page.click('#more');await page.click('#look');await settle(page);
  const clothes=page.locator('#rrows li').filter({hasText:'Clothes'});
  assert.match(await clothes.locator('.env3').textContent(),/Clothes30,01-/);
  await page.context().close()});

step('a backup can be saved, and restoring it brings back what is missing',async()=>{
  const page=await open({viewport:{width:1100,height:800}});
  await page.click('#backup');
  const[file]=await Promise.all([page.waitForEvent('download'),page.click('#kbsave')]);
  assert.match(file.suggestedFilename(),/^cashwise-backup-2027-02-14\.json$/);
  const backup=await readFile(await file.path(),'utf8');
  assert.equal(Object.keys(JSON.parse(backup).purchases).length,18);
  const[table]=await Promise.all([page.waitForEvent('download'),page.click('#kbcsv')]);
  const csv=await readFile(await table.path(),'utf8');
  assert.match(csv,/Date;Envelope;What;Amount\r\n2027-01-02;Transport;Deutschlandticket;49,00\r\n/);
  assert.equal(csv.trim().split('\r\n').length,19);
  // The same budget on a device that lost two purchases
  const less=sample();delete less.purchases.p8;delete less.purchases.p9;
  const other=await open({viewport:{width:1100,height:800}},{data:less});
  await other.click('#backup');await other.setInputFiles('#kbfile',{name:'backup.json',mimeType:'application/json',buffer:Buffer.from(backup)});
  await other.waitForSelector('#kbsay:not([hidden])');
  assert.match(await other.textContent('#kbsay'),/2 entries were missing/);
  assert.equal(Object.keys((await stored(other)).purchases).length,18);
  await other.setInputFiles('#kbfile',{name:'notes.json',mimeType:'application/json',buffer:Buffer.from('{"hello":1}')});
  await other.waitForFunction(()=>/not a Cashwise backup/.test(document.getElementById('kbsay').textContent));
  await page.context().close();await other.context().close()});

step('a refund puts money back into its envelope',async()=>{
  const page=await open(phone);
  await page.locator('#envs .tap').first().click();await page.click('#bback');
  assert.equal(await page.textContent('#bt'),'Refund in Groceries');
  await page.fill('#bamt','20');await page.fill('#bwhat','Pfand');await page.click('#bgo');await settle(page);
  assert.match(await page.locator('#envs .tap').first().getAttribute('aria-label'),/198,43/);
  assert.match(await page.locator('#buys .buy').first().textContent(),/Pfand Groceries, refund\+20,00/);
  const saved=Object.values((await stored(page)).purchases).find(p=>p.what==='Pfand');assert.equal(saved.cents,-2000);
  await page.locator('#buys .buy').first().click();
  assert.equal(await page.textContent('#bt'),'Edit refund in');assert.equal(await page.inputValue('#bamt'),'20,00');
  await page.context().close()});

step('a yearly cost is set aside in monthly parts',async()=>{
  const page=await open(phone);
  await page.click('#more');await page.click('#newcost');
  await page.fill('#camt','250');await page.selectOption('#ccat','home');await page.fill('#cwhat','Insurance');await page.selectOption('#cevery','12');
  assert.match(await page.textContent('#chint'),/20,83\s€ is set aside every month/);
  await page.click('#cgo');await settle(page);
  assert.match(await page.locator('#envs .env',{hasText:'Home'}).locator('.tap').getAttribute('aria-label'),/144,17/);
  assert.match(await page.locator('#costs .buy',{hasText:'Insurance'}).textContent(),/Home, 250\s€ a year−20,83/);
  const term=Object.values((await stored(page)).settings).find(r=>r.what==='Insurance').terms['2027-02'];
  assert.deepEqual(term,{cat:'home',cents:2083,every:12,total:25000});
  await page.locator('#costs .buy',{hasText:'Insurance'}).click();
  assert.equal(await page.inputValue('#camt'),'250,00');assert.equal(await page.inputValue('#cevery'),'12');
  await page.context().close()});

step('a savings goal with a date says what to put in each month',async()=>{
  const page=await open(phone);
  const goal=page.locator('#jars .env');await page.click('#deck .save');
  await goal.locator('.edit:not(.move)').click();await page.fill('#eby','2027-08');await page.click('#ego');await settle(page);
  assert.match(await goal.textContent(),/239\s€ a month until August/);
  assert.equal((await stored(page)).envelopes.holiday.goal.by,'2027-08');
  await page.context().close()});

step('income is compared with the budgets',async()=>{
  const page=await open(phone);
  await page.click('#more');await page.click('#newinc');await page.fill('#iamt','2000');await page.click('#igo');await settle(page);
  assert.match(await page.textContent('#facts'),/Income2\.000\s€Investing400\s€Budget2\.140\s€Budgets and investing over income540\s€/);
  await page.locator('#envs .env',{hasText:'Fun'}).locator('.edit:not(.move)').click();
  assert.match(await page.textContent('#eover'),/budgets and your investing then add up to 2\.540\s€, 540\s€ more than your income/);
  await page.fill('#eamt','');assert.equal(await page.isVisible('#eover'),false);
  assert.deepEqual((await stored(page)).settings.income.months,{'2027-02':200000});
  await page.context().close()});

step('earlier descriptions are offered and bring their last amount',async()=>{
  const page=await open(phone);
  await page.locator('#envs .env',{hasText:'Transport'}).locator('.tap').click();
  assert.deepEqual(await page.locator('#bwhats option').evaluateAll(o=>o.map(x=>x.value)),['Deutschlandticket']);
  await page.fill('#bwhat','deutschlandticket');
  assert.equal(await page.inputValue('#bamt'),'49,00');
  await page.context().close()});

step('a search looks through all months',async()=>{
  const page=await open(phone);
  await page.fill('#q','rewe');await settle(page);
  assert.equal(await page.locator('#buys .buy').count(),2);
  assert.match(await page.textContent('#buys'),/Monday, January 4/);
  await page.fill('#q','nothing like this');assert.match(await page.textContent('#buys'),/No purchases match/);
  await page.context().close()});

step('envelopes can be arranged',async()=>{
  const page=await open(phone);
  await page.click('#more');await page.click('#sort');
  await page.getByLabel('Move Fun up').click();await settle(page);await page.getByLabel('Move Fun up').click();await settle(page);
  await page.click('#dsort [data-x]');
  assert.deepEqual(await page.locator('#envs .name').allTextContents(),['Groceries','Eating out','Transport','Fun','Home','Clothes']);
  await page.context().close()});

step('the address ending in #purchase opens the purchase window',async()=>{
  const page=await open(phone,{hash:'#purchase'});
  await page.waitForSelector('#dbuy[open]');
  assert.equal(new URL(page.url()).hash,'');
  await page.context().close()});

step('the first visit offers the starting categories',async()=>{
  const page=await open(phone,{data:null});
  assert.equal(await page.locator('#rows .row').count(),6);
  await page.fill('#sa0','400');await page.click('#sgo');await page.waitForSelector('#envs .env');
  assert.equal(await page.locator('#envs .env').count(),1);
  await page.context().close()});

step('a purchase never goes to a closed envelope',async()=>{
  const data=sample();data.envelopes.groceries.closed='2027-02';
  const page=await open('iPhone 13',{data});
  await page.click('#log');
  const cat=await page.locator('#bcat').inputValue();
  assert.ok(cat&&cat!=='groceries',cat);
  await page.context().close()});

step('German shows German texts, and the language can be switched',async()=>{
  const page=await open('iPhone 13',{lang:'de'});
  assert.equal(await page.locator('#log').innerText(),'Ausgabe eintragen');
  assert.match(await page.locator('#sub').innerText(),/zum Ausgeben in Februar/);
  assert.ok(await page.locator('#envs .env .left').count()>0);
  await page.locator('#envs .tap').first().click();
  assert.equal(await page.locator('#bt').innerText(),'Ausgabe in Groceries');
  assert.ok((await page.locator('#dbuy').boundingBox()).height<=460);
  await page.fill('#bamt','12,50');await page.click('#bgo');
  assert.match(await page.locator('#toast').innerText(),/Rückgängig/);
  assert.equal(await page.evaluate(()=>document.body.innerText.match(/\b(Cancel|Undo|Edit|left of|purchase|envelope)\b/i)),null);
  await page.click('#tundo');await settle(page);await page.click('#lgo');assert.equal(await page.locator('#kinv').innerText(),'Investieren');
  const foot=await page.locator('#fcarry .foot').boundingBox();assert.ok(foot.height<60,'the three choices stay on one line');await page.click('#klater');
  await page.selectOption('#lng','en');await page.waitForFunction(()=>document.querySelector('#log')?.innerText==='Log a purchase');
  await page.context().close()});

step('the monthly investing is ticked off once it is sent',async()=>{
  const data=sample();delete data.settings['carry:2027-01_fun'];for(const id of['groceries','eating','transport','home','clothes','fun'])data.settings['carry:2027-01_'+id]={cat:id,month:'2027-01',to:id,at:9,t:1,...(id==='clothes'?{over:true,to:''}:{})};
  const page=await open(phone,{data});await settle(page);
  assert.equal(await page.isVisible('#rest'),false);
  assert.match(await page.locator('#inv').innerText(),/400\s€\s+to invest in February\s+Sent/);
  const box=await page.locator('#envs .env .left').first().boundingBox();
  assert.ok(box.y+box.height<page.viewportSize().height,'the first envelope still shows what is left without scrolling');
  await page.click('#ivgo');await settle(page);
  // Once it is sent the strip is gone, and the black card says so
  assert.equal(await page.isVisible('#inv'),false);assert.equal(await page.textContent('#sub3'),'2 months in a row');assert.equal(await page.locator('#total3 number-flow').evaluate(e=>e.value),800);
  assert.deepEqual((await stored(page)).settings.invest.sent,{'2027-01':40000,'2027-02':40000});
  await page.click('#tundo');await settle(page);
  assert.match(await page.locator('#inv').innerText(),/400\s€\s+to invest in February/);
  // The plan: a new amount counts from the month on screen
  await page.click('#iopen');assert.match(await page.textContent('#nsum'),/Invested so far400\s€In a row1 month/);
  // The years ahead: 400 to start with and 400 a month, at 5% a year
  assert.match(await page.textContent('#nworth'),/About 163\.\d{3}\s€ in 20 years/);assert.match(await page.textContent('#nkey'),/Growth 6\d\.\d{3}\s€Paid in 96\.400\s€/);assert.equal(await page.textContent('#nend'),'2047');
  await page.fill('#nyears','10');assert.match(await page.textContent('#nworth'),/in 10 years/);assert.equal(await page.textContent('#nend'),'2037');await page.fill('#nyears','20');
  await page.fill('#nbase','500');await page.fill('#nrate','abc');await page.click('#ngo');assert.equal(await page.isVisible('#nerr'),true);
  await page.fill('#nrate','6,5');await page.click('#ngo');await settle(page);
  const plan=(await stored(page)).settings.invest;
  assert.deepEqual(plan.months,{'2027-01':40000,'2027-02':50000});assert.equal(plan.rate,6.5);
  assert.match(await page.locator('#inv').innerText(),/500\s€\s+to invest in February/);
  await page.click('#prev');await settle(page);assert.equal(await page.isVisible('#inv'),false);assert.equal(await page.textContent('#sub3'),'January is sent');
  // Undo of a tick leaves a change made to the plan in between, and 0 ends the plan
  await page.click('#next');await settle(page);await page.click('#ivgo');await settle(page);await page.click('#deck .inv');await page.click('#newinv');await page.fill('#nbase','0');await page.click('#ngo');await settle(page);await page.click('#tundo');await settle(page);
  const after=(await stored(page)).settings.invest;assert.equal(after.months['2027-02'],0);assert.deepEqual(after.sent,{'2027-01':40000});
  await page.context().close()});

// How high the tree stands on the canvas, in rows from the bottom
const grown=page=>page.evaluate(()=>{const c=document.querySelector('#plant canvas'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;for(let i=3;i<d.length;i+=4)if(d[i]>60)return c.height-(i/4/c.width|0);return 0});
step('the black card starts with a seed, and the tree grows with what is paid in',async()=>{
  const data=sample();delete data.settings.invest;
  const page=await open(phone,{data,lang:'de'});await settle(page);await page.click('#deck .inv');await settle(page);
  const b=page.locator('#newinv');assert.equal(await b.innerText(),'Monatsbetrag festlegen');assert.equal(await b.getAttribute('class'),'main');
  assert.equal(await page.isVisible('#ivgo2'),false);assert.equal(await page.isVisible('#gfig'),false);assert.equal(await page.textContent('#gworth'),'Pflanz deinen Geldbaum');const seed=await grown(page);
  // The seed itself opens the plan, and the shoot comes up once the window is closed
  await page.click('#plant');assert.equal(await page.evaluate(()=>document.activeElement.id),'nbase');
  await page.fill('#nbase','400');await page.click('#ngo');await settle(page);await settle(page);
  assert.equal(await page.textContent('#gworth'),'Der erste Trieb ist da');const shoot=await grown(page);assert.notEqual(shoot,seed);
  // With a plan the sending comes first, and the plan is the quiet button next to it
  assert.equal(await page.locator('#ivgo2').innerText(),'Überwiesen');
  assert.equal(await b.innerText(),'Investitionsplan');assert.equal(await b.getAttribute('class'),'ghost');
  await page.click('#ivgo2');await page.waitForFunction(()=>!document.querySelector('.drop'));await settle(page);await settle(page);
  assert.match(await page.textContent('#gworth'),/Heute: 400\s€/);const one=await grown(page);assert.ok(one>shoot+30,shoot+' '+one);
  await page.fill('#gyear','30');await settle(page);
  assert.match(await page.textContent('#gworth'),/Etwa 32\d\.\d{3}\s€ in 30 Jahren/);assert.ok(await grown(page)>one*2);
  assert.match(await page.textContent('#gkey'),/Wachstum 18\d\.\d{3}\s€Eingezahlt 144\.400\s€/);
  await page.context().close()});

step('a tree without motion is simply there',async()=>{
  const page=await open({...phone,reducedMotion:'reduce'});await settle(page);await page.click('#deck .inv');
  const was=await grown(page);await page.click('#ivgo2');await page.waitForTimeout(100);assert.equal(await page.locator('.drop').count(),0);assert.ok(await grown(page)>was);
  await page.context().close()});

step('a savings goal is a jar that fills with coins',async()=>{
  const page=await open(phone);await settle(page);await page.click('#deck .save');const coins=()=>page.locator('#jars .heap>g').count();
  const few=await coins();assert.ok(few>0&&few<20,'a little is in it: '+few);
  await page.locator('#jars .tap').click();await page.fill('#vamt','100');await page.click('#vgo');await settle(page);await settle(page);
  const more=await coins();assert.ok(more>few,few+' '+more);
  await page.click('#tundo');await settle(page);await settle(page);assert.equal(await coins(),few);
  await page.context().close()});

step('money left over at the end of a month can go to investing',async()=>{
  const page=await open(phone);await settle(page);
  assert.equal(await page.isVisible('#inv'),false,'the leftover is decided first');
  await page.click('#lgo');
  for(let i=0;i<4;i++){await page.waitForTimeout(450);await page.click('#kinv');await settle(page)}
  await page.waitForTimeout(450);await page.click('#kfresh');await settle(page);assert.equal(await page.isVisible('#dcarry'),false);
  assert.match(await page.locator('#toast').innerText(),/325,67\s€ to invest, started fresh/);
  assert.match(await page.locator('#inv').innerText(),/725,67\s€\s+to invest in February: 400\s€ and 325,67\s€ on top/);
  assert.match(await page.textContent('#moves'),/left from January, to Investing/);
  assert.match(await page.locator('#envs .tap').first().getAttribute('aria-label'),/178,43/,'the envelope starts the month with its own budget only');
  await page.click('#ivgo');await settle(page);
  assert.equal(await page.locator('#total3 number-flow').evaluate(e=>e.value),1125.67);assert.equal(await page.textContent('#sub3'),'2 months in a row');
  await page.context().close()});

// Answers the whole strip: groceries, eating out, transport, home and then clothes, which went over
const answer=async(page,list)=>{await page.click('#lgo');for(const b of list){await page.waitForTimeout(450);await page.click(b);await settle(page)}};
step('an envelope asks about its leftover once, and its rule does it from then on',async()=>{
  const page=await open(phone);await settle(page);
  assert.match(await page.textContent('#lsay'),/left over from January in 4 envelopes, and 59\s€ over/);
  await page.click('#lgo');assert.match(await page.textContent('#kwhen'),/Your answer counts for every month/);await page.click('#klater');
  const before=await stored(page);
  await answer(page,['#kkeep','#kinv','#ksave','#kkeep','#kfresh']);
  assert.equal(await page.isVisible('#rest'),false);
  let data=await stored(page);
  assert.deepEqual(['groceries','eating','transport','home','clothes'].map(c=>data.envelopes[c].rest),[{'2027-01':'groceries'},{'2027-01':'invest'},{'2027-01':'holiday'},{'2027-01':'home'},undefined]);
  // Undo takes back the answers and the rules
  await page.click('#tundo');await settle(page);data=await stored(page);
  assert.ok(['groceries','transport','home','eating'].every(c=>!('rest'in data.envelopes[c])));assert.match(await page.textContent('#lsay'),/in 4 envelopes/);
  assert.deepEqual(Object.keys(data.settings).filter(k=>!data.settings[k].gone).sort(),Object.keys(before.settings).sort());
  await answer(page,['#kkeep','#kinv','#ksave','#kkeep','#kfresh']);data=await stored(page);await page.context().close();
  // March: what was left in February is where the rules say, and a note says so once
  const march=await open(phone,{data,now:'2027-03-02T10:00:00+01:00'});await settle(march);
  assert.match(await march.textContent('#ttext'),/From February: 589,60\s€ kept, 41\s€ saved/);
  assert.match(await march.textContent('#lsay'),/^left over from February in Clothes and Fun, and 17\s€ over/,'only envelopes without a rule ask');
  assert.match(await march.locator('#envs .tap').first().getAttribute('aria-label'),/709,60/);
  const now=await stored(march);assert.equal(Object.keys(now.settings).some(k=>k.startsWith('carry:2027-02')),false,'nothing is written');
  // One month can still go elsewhere, and the rule stays
  await march.locator('#moves .buy',{hasText:'Groceries kept from February'}).click();assert.match(await march.textContent('#kwhen'),/Only February changes/);
  await march.waitForTimeout(450);await march.click('#kinv');await settle(march);
  assert.match(await march.locator('#envs .tap').first().getAttribute('aria-label'),/450\s€/);assert.deepEqual((await stored(march)).envelopes.groceries.rest,{'2027-01':'groceries'});
  await march.click('#tundo');await settle(march);assert.match(await march.locator('#envs .tap').first().getAttribute('aria-label'),/709,60/);
  // Deleting the goal keeps what went there and asks again
  await march.click('#deck .save');await march.locator('#jars .edit:not(.move)').click();await march.click('#edel');await march.click('#edel');await settle(march);
  let after=await stored(march);assert.equal(after.settings['carry:2027-02_transport'].to,'holiday');assert.equal(after.settings['carry:2027-02_transport'].auto,undefined);
  await march.click('#tundo');await settle(march);after=await stored(march);assert.ok(after.settings['carry:2027-02_transport'].gone);assert.ok(!after.envelopes.holiday.gone);
  await march.context().close()});

step('overspending can come out of the next month of the same envelope',async()=>{
  const page=await open(phone);await settle(page);
  await answer(page,['#kkeep','#kkeep','#kkeep','#kkeep']);
  assert.equal(await page.textContent('#kt'),'Over in Clothes');assert.match(await page.textContent('#ksum'),/Clothes in February50,01\s€ → -8,99\s€/);
  assert.equal(await page.isVisible('#kkeep'),false);assert.equal(await page.textContent('#kdebt'),'Take it from February');
  await page.click('#kdebt');await settle(page);
  const clothes=page.locator('#envs .tap[aria-label^="Clothes"]');assert.match(await clothes.getAttribute('aria-label'),/8,99\s€ over 41\s€/);
  assert.match(await page.textContent('#moves'),/Clothes was over in January−59,00/);
  // It can be changed afterwards
  await page.locator('#moves .buy',{hasText:'was over in'}).click();await page.waitForTimeout(450);assert.equal(await page.isDisabled('#kdebt'),true);
  await page.click('#kfresh');await settle(page);assert.match(await clothes.getAttribute('aria-label'),/50,01\s€ left of 100/);assert.equal(await page.isVisible('#rest'),false);
  await page.click('#tundo');await settle(page);assert.match(await clothes.getAttribute('aria-label'),/8,99\s€ over 41\s€/);
  await page.context().close()});

step('the rule can be set and changed in the envelope window',async()=>{
  const page=await open(phone);await settle(page);
  const edit=async v=>{await page.locator('#envs .edit:not(.move)').first().click();const was=await page.inputValue('#erest');await page.selectOption('#erest',v);await page.click('#ego');await settle(page);return was};
  assert.equal(await edit('invest'),'');
  assert.match(await page.textContent('#lsay'),/in 3 envelopes/,'what still waited follows the rule');assert.match(await page.textContent('#moves'),/Groceries left from January, to Investing81,17/);
  assert.equal(await edit('ask'),'invest');assert.deepEqual((await stored(page)).envelopes.groceries.rest,{'2027-01':'invest','2027-02':'ask'});
  assert.match(await page.textContent('#moves'),/to Investing81,17/,'January stays as it was');
  // Ask every month: an answer is not made a rule
  await page.context().close();
  const data=sample();data.envelopes.groceries.rest={'2027-01':'ask'};const ask=await open(phone,{data});await ask.click('#lgo');
  assert.equal(await ask.textContent('#kt'),'Left in Groceries');assert.doesNotMatch(await ask.textContent('#kwhen'),/every month/);
  await ask.waitForTimeout(450);await ask.click('#kkeep');await settle(ask);assert.deepEqual((await stored(ask)).envelopes.groceries.rest,{'2027-01':'ask'});
  await ask.context().close();
  // A new envelope can have its rule from the start, and a savings goal has none
  const fresh=await open(phone);await fresh.click('#more');await fresh.click('#new');await fresh.fill('#ename','Books');await fresh.fill('#eamt','30');await fresh.selectOption('#erest','own');
  assert.ok((await fresh.locator('#denv').boundingBox()).height<=460);await fresh.click('#ego');await settle(fresh);
  const[id,books]=Object.entries((await stored(fresh)).envelopes).find(([,e])=>e.name==='Books');assert.deepEqual(books.rest,{'2027-02':id});
  await fresh.click('#deck .save');await fresh.click('#newgoal');assert.equal(await fresh.isVisible('#erest'),false);
  await fresh.context().close()});

step('the purchase window says what the amount could become',async()=>{
  const page=await open(phone);
  await page.locator('#envs .tap').first().click();
  assert.equal(await page.isVisible('#bfut'),false);
  await page.fill('#bamt','60');
  assert.match(await page.locator('#bfut').innerText(),/Invested instead: about 159\s€ in 20 years/);
  await page.click('#bfut');await settle(page);
  assert.equal(await page.getAttribute('#bfut','aria-pressed'),'true');
  assert.ok(await page.locator('#cash svg').count()>=3,'the notes show the later amount');
  const d=await page.locator('#dbuy').boundingBox();assert.ok(d.y+d.height<=page.viewportSize().height,'the window fits');
  assert.equal(await page.isVisible('#bskip'),true);assert.equal(await page.isVisible('#bback'),false);
  await page.click('#bfut');await page.click('#bback');assert.equal(await page.isVisible('#bfut'),false,'a refund has no such line');
  await page.context().close()});

step('a purchase can go to investing instead, or wait a day',async()=>{
  const page=await open(phone);const first=page.locator('#envs .tap').first();
  await first.click();await page.fill('#bamt','60');assert.equal(await page.isVisible('#bskip'),false);
  await page.click('#bfut');await page.click('#bskip');
  assert.match(await page.textContent('#bt'),/Not bought from Groceries/);assert.equal(await page.isVisible('#bgo'),false);assert.equal(await page.inputValue('#bamt'),'60');
  await page.click('#binv');await settle(page);
  assert.match(await page.locator('#toast').innerText(),/60\s€ from Groceries goes to investing instead/);
  assert.match(await first.getAttribute('aria-label'),/118,43/);
  assert.match(await page.textContent('#moves'),/Groceries to Investing60,00/);
  assert.ok(Object.entries((await stored(page)).settings).some(([k,v])=>k.startsWith('move:')&&v.to==='invest'&&v.cents===6000));
  // A move to investing can only be deleted
  await page.locator('#moves .buy',{hasText:'Investing'}).click();assert.equal(await page.isVisible('#vgo'),false);assert.match(await page.textContent('#vhint'),/instead of being spent/);await page.click('#dmove [data-x]');
  // From 100 on, waiting is offered without asking
  await first.click();await page.fill('#bamt','120');await page.fill('#bwhat','Headphones');
  assert.equal(await page.isVisible('#bwait'),true);
  const d=await page.locator('#dbuy').boundingBox();assert.ok(d.y+d.height<=page.viewportSize().height,'the window fits');
  await page.click('#bwait');await settle(page);
  assert.match(await page.textContent('#waits'),/Headphones Groceries, until tomorrow120,00/);
  assert.match(await first.getAttribute('aria-label'),/118,43/,'nothing has left the envelope');
  await page.clock.fastForward('25:00:00');await page.click('#next');await page.click('#prev');await settle(page);
  assert.match(await page.textContent('#waits'),/ready to decide/);
  await page.locator('#waits .buy').click();assert.match(await page.textContent('#wsay'),/Waiting since Sunday, February 14\. Invested instead: about 318\s€ in 20 years\./);
  await page.click('#wbuy');await settle(page);
  assert.equal(await page.isVisible('#held'),false);assert.match(await first.getAttribute('aria-label'),/1,57\s€ over/);
  const bought=Object.values((await stored(page)).purchases).find(b=>b.what==='Headphones');assert.equal(bought.date,'2027-02-15');assert.equal(bought.cents,12000);
  await page.context().close()});

const moved=async page=>Object.entries((await stored(page)).settings).filter(([k,v])=>k.startsWith('move:')&&k!=='move:m1'&&!v.gone).map(([k,v])=>v);
step('what was wanted but not bought is saved from the first screen',async()=>{
  const page=await open(phone),first=page.locator('#envs .tap').first();await page.click('#nobuy');
  assert.equal(await page.isVisible('#bdate'),false);assert.equal(await page.isVisible('#bgoal'),false,'one goal needs no choice');
  await page.selectOption('#bcat','groceries');await page.fill('#bwhat','Sneakers');await page.fill('#bamt','500');
  await page.click('#bsave');assert.match(await page.textContent('#berr'),/There is only 178,43\s€ left in Groceries/);
  // The return key cannot know where the money should go
  await page.fill('#bamt','79');await page.press('#bamt','Enter');assert.equal(await page.isVisible('#dbuy'),true);assert.deepEqual(await moved(page),[]);
  const d=await page.locator('#dbuy').boundingBox();assert.ok(d.y+d.height<=page.viewportSize().height,'the window fits');
  const n=Object.keys((await stored(page)).purchases).length;
  await page.click('#bsave');await settle(page);
  assert.match(await page.locator('#toast').innerText(),/79\s€ from Groceries saved for Holiday in Portugal instead/);
  assert.match(await first.getAttribute('aria-label'),/99,43/);assert.match(await page.textContent('#moves'),/Groceries to Holiday in Portugal instead of Sneakers79,00/);
  const[v]=await moved(page);assert.deepEqual([v.from,v.to,v.cents,v.month,v.what],['groceries','holiday',7900,'2027-02','Sneakers']);
  assert.equal(Object.keys((await stored(page)).purchases).length,n,'it is no purchase');
  // Changing the amount later keeps what it was
  await page.locator('#moves .buy',{hasText:'Sneakers'}).click();await page.fill('#vamt','70');await page.click('#vgo');await settle(page);
  const[w]=await moved(page);assert.deepEqual([w.cents,w.what],[7000,'Sneakers']);
  // The purchase window is itself again afterwards
  await page.click('#log');assert.equal(await page.isVisible('#bgo'),true);assert.equal(await page.isVisible('#bdate'),true);assert.equal(await page.isVisible('#bsave'),false);
  await page.context().close()});

step('not bought can be undone, and several goals offer a choice',async()=>{
  const data=sample();data.envelopes.bike={name:'New bike',budgets:{},goal:{cents:80000,since:'2027-01'},order:100,tint:10,t:1};
  const page=await open(phone,{data});await page.click('#nobuy');await page.selectOption('#bcat','groceries');await page.fill('#bamt','20');
  assert.equal(await page.inputValue('#bgoal'),'holiday','the goal that was filled last comes first');
  await page.selectOption('#bgoal','bike');await page.fill('#bamt','25');assert.equal(await page.inputValue('#bgoal'),'bike');
  await page.click('#bsave');await settle(page);assert.equal((await moved(page))[0].to,'bike');
  await page.click('#tundo');await settle(page);assert.deepEqual(await moved(page),[]);
  await page.context().close()});

step('without a savings goal, not bought makes one first and comes back',async()=>{
  const data=sample();delete data.envelopes.holiday;delete data.settings['move:m1'];delete data.settings['carry:2027-01_fun'];
  const page=await open(phone,{data});await page.click('#nobuy');await page.selectOption('#bcat','groceries');await page.fill('#bamt','30');await page.fill('#bwhat','Book');
  assert.equal(await page.textContent('#bsave'),'New goal');await page.click('#bsave');
  await page.fill('#ename','Boat');await page.fill('#eamt','900');await page.click('#ego');await settle(page);
  assert.deepEqual([await page.inputValue('#bcat'),await page.inputValue('#bamt'),await page.inputValue('#bwhat'),await page.textContent('#bsave')],['groceries','30','Book','Save it']);
  await page.click('#bsave');await settle(page);
  const data2=await stored(page),[v]=await moved(page);assert.equal(data2.envelopes[v.to].name,'Boat');assert.equal(v.cents,3000);
  await page.context().close()});

step('a purchase that waited can be saved instead',async()=>{
  const data=sample();data.settings['wait:w1']={cat:'groceries',cents:12000,what:'Headphones',at:Date.parse('2027-02-12T10:00:00Z'),t:1};
  const page=await open(phone,{data,lang:'de'});await page.locator('#waits .buy').click();assert.equal(await page.textContent('#wsave'),'Sparen');
  await page.click('#wsave');await settle(page);assert.match(await page.locator('#toast').innerText(),/120\s€ aus Groceries stattdessen gespart für Holiday in Portugal/);
  assert.equal(await page.isVisible('#held'),false);assert.equal((await moved(page))[0].to,'holiday');
  await page.click('#tundo');await settle(page);assert.equal(await page.isVisible('#held'),true);assert.deepEqual(await moved(page),[]);
  await page.context().close()});

step('a budget with money left can be lowered, and the difference invested',async()=>{
  const page=await open(phone);await page.click('#lgo');
  assert.match(await page.locator('#klow').innerText(),/Lower the Groceries budget to 410\s€ and invest 40\s€ more every month/);
  await page.waitForTimeout(450);await page.click('#klow');await settle(page);
  let data=await stored(page);assert.equal(data.envelopes.groceries.budgets['2027-02'],41000);assert.equal(data.settings.invest.months['2027-02'],44000);
  assert.match(await page.locator('#klow').innerText(),/Groceries is 410\s€ a month now, and 40\s€ more goes to investing\. Take it back/);
  await page.click('#klow');await settle(page);
  data=await stored(page);assert.deepEqual(data.envelopes.groceries.budgets,{'2027-01':45000});assert.equal(data.settings.invest.months['2027-02'],40000);
  assert.match(await page.locator('#klow').innerText(),/Lower the Groceries budget/);
  await page.context().close()});

step('a recurring cost says what it costs a year and can be stopped to invest it',async()=>{
  const page=await open(phone);await settle(page);
  assert.match(await page.locator('#costs .buy',{hasText:'Rent'}).textContent(),/Home, 11\.400\s€ a year/);
  await page.locator('#costs .buy',{hasText:'Gym'}).click();
  assert.match(await page.textContent('#chint'),/That is 300\s€ a year\. Invested instead, about 9\.920\s€ in 20 years\./);
  await page.click('#cinv');await settle(page);
  assert.match(await page.locator('#toast').innerText(),/Gym stops, and 25\s€ more goes to investing every month/);
  const data=await stored(page);
  assert.equal(data.settings['recurring:gym'].terms['2027-02'].cents,0);assert.equal(data.envelopes.fun.budgets['2027-02'],9500);assert.equal(data.settings.invest.months['2027-02'],42500);
  await page.click('#tundo');await settle(page);
  const back=await stored(page);assert.equal(back.settings['recurring:gym'].terms['2027-02'],undefined);assert.deepEqual(back.envelopes.fun.budgets,{'2027-01':12000});assert.equal(back.settings.invest.months['2027-02'],40000);
  await page.context().close()});

step('half of a rise in income is offered to investing, and days without a purchase are counted',async()=>{
  const page=await open(phone);
  await page.click('#more');assert.match(await page.textContent('#facts'),/Days without a purchase5 of 14/);
  await page.click('#newinc');await page.fill('#iamt','2000');assert.equal(await page.isVisible('#irl'),false);await page.click('#igo');await settle(page);
  await page.click('#newinc');await page.fill('#iamt','2300');
  assert.match(await page.locator('#irl').innerText(),/Invest half of the rise: 150\s€ more every month/);
  await page.click('#igo');await settle(page);
  const data=await stored(page);assert.equal(data.settings.income.months['2027-02'],230000);assert.equal(data.settings.invest.months['2027-02'],55000);
  await page.click('#look');await settle(page);assert.match(await page.textContent('#rdays'),/5 of 14 days without a purchase\./);
  await page.context().close()});

step('a tap turns the card over to the month at a glance, and back',async()=>{
  const data=sample();data.purchases.trip={cat:'holiday',cents:1000,what:'Guidebook',date:'2027-01-03',month:'2027-01',at:1,t:1};
  const page=await open(phone,{data});await settle(page);
  // The turn runs in real time, not on the page's clock, and takes longer on a slow machine: wait for its end
  const facing=(up,away)=>page.waitForFunction(([u,a])=>{const v=s=>getComputedStyle(document.querySelector(s)).visibility;return v(u)==='visible'&&v(a)==='hidden'},[up,away],{timeout:10000});
  await facing('.obverse','.rear');
  await page.tap('#flip');await settle(page);
  await facing('.rear','.obverse');
  assert.deepEqual(await page.locator('#sign li').allInnerTexts().then(l=>l.map(t=>t.replace(/\s+/g,' '))),['Bäcker −23,15 €','Shoes −49,99 €','Großeinkauf −118,90 €']);
  assert.match(await page.textContent('#glance'),/a day until the 28th31\s€of 400\s€ invested0\s€/);
  assert.equal(await page.isVisible('#dbuy'),false);
  // Another month keeps the card turned and shows that month
  await page.click('#prev');await settle(page);
  assert.match(await page.textContent('#glance'),/spent in January1\.812,33\s€invested in January400\s€/);
  // Beside the purchases, which open when they are tapped
  await page.tap('#flip',{position:{x:180,y:200}});await settle(page);
  await facing('.obverse','.rear');
  await page.context().close()});

// A finger on the card, in real time: from a place on it to a place on the screen
async function hand(page){
  const touch=await page.context().newCDPSession(page),send=(type,x,y)=>touch.send('Input.dispatchTouchEvent',{type:'touch'+type,touchPoints:type==='End'||type==='Cancel'?[]:[{x,y}]});
  const card=()=>page.locator('#card').boundingBox();
  const drag=async(x,y,X,Y,{hold=0,stay=250,n=10}={})=>{
    await send('Start',x,y);if(hold)await page.waitForSelector('.slide.held');
    for(let i=1;i<=n;i++){await send('Move',x+(X-x)*i/n,y+(Y-y)*i/n);await page.waitForTimeout(16)}
    await page.waitForTimeout(stay)};
  return{send,card,drag}}

step('press and hold on the card opens the purchase window when it is let go',async()=>{
  const page=await open(phone);await settle(page);const{send,card,drag}=await hand(page),b=await card();
  for(const[fx,fy]of[[.5,.5],[.9,.15],[.1,.9]]){
    await send('Start',b.x+b.width*fx,b.y+b.height*fy);await page.waitForSelector('.slide.held');
    assert.match(await page.textContent('#tip'),/Let go to log a purchase/);
    await send('End');await page.waitForTimeout(400);
    assert.equal(await page.isVisible('#dbuy'),true);
    assert.equal(await page.evaluate(()=>document.activeElement.id),'bamt');
    assert.equal(await page.getAttribute('#flip','aria-pressed'),'false','the card did not turn');
    await page.click('#dbuy [data-x]')}
  // The next tap turns it as usual; let go of beside the envelopes, the card goes home and nothing happens
  await page.tap('#flip');assert.equal(await page.getAttribute('#flip','aria-pressed'),'true');
  await drag(b.x+50,b.y+60,b.x+50,b.y+130);await send('End');await page.waitForTimeout(500);
  assert.equal(await page.isVisible('#dbuy'),false);assert.equal(await page.getAttribute('#flip','aria-pressed'),'true');
  assert.equal(await page.locator('.card.out').count(),0);assert.equal(await page.locator('#card .turn').first().evaluate(e=>e.style.translate),'');
  await page.mouse.move(b.x+90,b.y+190);await page.mouse.down();await page.waitForSelector('.slide.held');await page.mouse.up();await page.waitForTimeout(200);
  assert.equal(await page.isVisible('#dbuy'),true);assert.equal(await page.getAttribute('#flip','aria-pressed'),'true');
  await page.context().close()});

step('the card is dragged onto an envelope to pay from it',async()=>{
  const page=await open(phone);await settle(page);const{send,card,drag}=await hand(page),b=await card();
  const env=i=>page.locator('#envs .env').nth(i).boundingBox();
  let e=await env(1);await drag(b.x+180,b.y+120,e.x+80,e.y+80);
  assert.equal(await page.locator('.env.near .name').textContent(),'Eating out');assert.equal(await page.textContent('#tip'),'Pay from Eating out');
  e=await env(0);await send('Move',e.x+80,e.y+80);await page.waitForTimeout(100);
  await send('End');
  assert.equal(await page.textContent('#bt'),'Log a purchase in Groceries');assert.equal(await page.evaluate(()=>document.activeElement.id),'bamt','the keyboard opens');
  assert.equal(await page.locator('#dbuy .purse').count(),1,'its money comes out');assert.equal(await page.locator('.env.near').count(),0);
  await page.fill('#bamt','37,80');await page.click('#bgo');await settle(page);
  assert.match(await page.locator('#envs .tap').first().getAttribute('aria-label'),/140,63/);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),390,'nothing widens the page');
  // Staying at the lower edge brings the envelopes further down
  await drag(b.x+180,b.y+120,b.x+180,650,{stay:900});assert.ok(await page.evaluate(()=>scrollY)>60);
  await send('Move',b.x+80,300);await page.waitForTimeout(150);const at=await page.evaluate(()=>scrollY);await page.waitForTimeout(300);assert.equal(await page.evaluate(()=>scrollY),at);
  await send('Cancel');await page.waitForTimeout(400);assert.equal(await page.isVisible('#dbuy'),false);
  // Upwards the page scrolls as ever. Scrolled down, the card is picked up by holding it
  await page.evaluate(()=>scrollTo(0,0));await page.waitForTimeout(200);
  await drag(b.x+180,b.y+200,b.x+180,b.y+100);await send('End');await page.waitForTimeout(500);
  const y=await page.evaluate(()=>scrollY);assert.ok(y>40,'the page scrolled: '+y);assert.equal(await page.isVisible('#dbuy'),false);
  const c=await card();e=await env(1);await drag(c.x+180,c.y+c.height-30,e.x+80,e.y+110,{hold:1});await send('End');
  assert.equal(await page.textContent('#bt'),'Log a purchase in Eating out');
  await page.context().close()});

step('a swipe changes between the cards for spending, savings and investing',async()=>{
  const page=await open(phone);await settle(page);const{send,card,drag}=await hand(page),b=await card(),y=b.y+110;
  const kind=()=>page.evaluate(()=>document.body.dataset.kind||'spend'),swipe=async d=>{await drag(b.x+180-d/2,y,b.x+180+d/2,y+8,{stay:0});await send('End');await settle(page)};
  await swipe(100);assert.equal(await kind(),'spend','there is nothing before the first');
  await swipe(-160);assert.equal(await kind(),'save');
  assert.match(await page.locator('.slide.save .say').innerText(),/saved\s+for Holiday in Portugal/);assert.equal(await page.isVisible('#jars .env'),true);assert.equal(await page.isVisible('#envs'),false);assert.equal(await page.isVisible('#log'),false);
  // The gold card puts money into a goal
  const g=await page.locator('#jars .env').boundingBox();await drag(b.x+180,y,g.x+80,g.y+90);await send('End');
  assert.match(await page.textContent('#vt'),/Put into Holiday in Portugal/);await page.click('#dmove [data-x]');await page.waitForTimeout(450);
  await swipe(-160);assert.equal(await kind(),'inv');
  assert.match(await page.locator('.slide.inv .say').innerText(),/invested\s+400\s€ to send in February/);
  assert.match(await page.textContent('#gworth'),/Today: 400\s€/);await page.fill('#gyear','20');assert.match(await page.textContent('#gworth'),/About 163\.\d{3}\s€ in 20 years/);assert.equal(await page.isVisible('#envs'),false);
  await page.click('#ivgo2');await settle(page);assert.match(await page.textContent('#sub3'),/2 months in a row/);assert.equal(await page.isVisible('#ivgo2'),false);
  await swipe(-160);assert.equal(await kind(),'inv','and nothing after the last');
  // A turned card is put away face up, and the small cards under it lead there too
  await page.tap('#flip');assert.equal(await page.getAttribute('#flip','aria-pressed'),'true');await swipe(160);assert.equal(await kind(),'save');assert.equal(await page.getAttribute('#flip','aria-pressed'),'false');
  await page.click('#deck button');assert.equal(await kind(),'spend');assert.equal(await page.isVisible('#envs'),true);await page.waitForTimeout(450);assert.equal(await page.locator('.slide.turned').count(),0);
  await page.context().close()});

step('the back of the card opens purchases and prints the statement',async()=>{
  const page=await open(phone);await settle(page);await page.tap('#flip');await page.waitForTimeout(800);
  await page.locator('#sign button',{hasText:'Shoes'}).tap();
  assert.equal(await page.inputValue('#bamt'),'49,99');assert.equal(await page.inputValue('#bwhat'),'Shoes');
  await page.fill('#bamt','59,99');await page.click('#bgo');await settle(page);
  assert.match(await page.locator('#sign button',{hasText:'Shoes'}).innerText(),/59,99/);assert.equal(await page.getAttribute('#flip','aria-pressed'),'true');
  await page.locator('.slide.on .stripe').tap();await settle(page);
  assert.match(await page.textContent('#rtotal'),/1\.676,56/);
  const c=await page.locator('#card').boundingBox(),s=await page.locator('.feed').boundingBox();assert.ok(s.y<c.y+c.height&&s.y>c.y+c.height/2,'the paper comes from under the card');
  await page.locator('.slide.on .stripe').tap();await settle(page);
  assert.equal(await page.isVisible('#review'),false);assert.equal(await page.isVisible('#envs'),true);
  await page.context().close()});

step('the metal shows how the month is going',async()=>{
  const mood=async cents=>{const data=sample();if(cents)data.purchases.x={cat:'home',cents,what:'',date:'2027-02-13',month:'2027-02',at:1,t:1};const page=await open(phone,{data});await settle(page);
    const m=[await page.locator('.slide').first().getAttribute('data-mood'),await page.textContent('#sub')];await page.context().close();return m};
  const[calm,fast,out]=await Promise.all([mood(0),mood(30000),mood(50000)]);
  assert.equal(calm[0],'calm');assert.equal(fast[0],'restless');assert.match(fast[1],/only 11\s€ a day/);assert.equal(out[0],'dull')});

step('the back of the card fits on every phone, in both languages',async()=>{
  await Promise.all(['en','de'].map(async lang=>{
    const page=await open(phone,{lang});await settle(page);await page.tap('#flip');
    for(const width of[320,360,390,430]){
    await page.setViewportSize({width,height:700});await settle(page);
    const over=await page.evaluate(()=>{const f=document.querySelector('.rear'),g=document.querySelector('#glance'),s=document.querySelector('#sign');
      return[f.scrollHeight-f.clientHeight,f.scrollWidth-f.clientWidth,s.offsetTop+s.offsetHeight-g.offsetTop,g.scrollWidth-g.clientWidth,Math.max(...[...g.querySelectorAll('dt')].map(e=>e.offsetHeight))-20]});
    assert.ok(over.every(n=>n<=0),`${width} ${lang}: ${over}`)}
    await page.context().close()}))});

step('with little room above the keyboard the money of the envelope still shows',async()=>{
  const page=await open(phone);await settle(page);
  for(const height of[400,430,460]){
    await page.setViewportSize({width:390,height:780});await page.locator('#envs .tap').first().click();
    await page.setViewportSize({width:390,height});await page.fill('#bamt','37,80');await page.waitForTimeout(300);
    const[peek,over]=await page.evaluate(()=>{const f=document.querySelector('#fbuy');return[parseFloat(document.querySelector('#dbuy').style.getPropertyValue('--peek')),f.scrollHeight-f.clientHeight]});
    assert.ok(peek>=28,`${peek} at ${height}`);assert.equal(over,0);
    await page.click('#dbuy [data-x]');await page.waitForFunction(()=>!document.querySelector('.purse'))}
  await page.context().close()});

step('a purchase window left open overnight takes the new day, and the new month comes when it closes',async()=>{
  const page=await open(phone,{now:'2027-02-28T22:00:00+01:00'});
  const wake=()=>page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await page.locator('#envs .tap').first().click();await page.fill('#bamt','10');
  await page.clock.setSystemTime(new Date('2027-03-01T08:00:00+01:00'));await wake();
  assert.equal(await page.inputValue('#bdate'),'2027-03-01');assert.equal(await page.inputValue('#bamt'),'10');
  assert.match(await page.textContent('#mon'),/February/);
  await page.click('#dbuy [data-x]');await settle(page);assert.match(await page.textContent('#mon'),/March/);
  await page.context().close()});

step('restoring a backup brings back what was deleted since',async()=>{
  const page=await open(phone);await page.locator('#buys .buy').first().click();await page.click('#bdel');await settle(page);
  await page.click('#backup');await page.setInputFiles('#kbfile',{name:'b.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(sample()))});
  await page.waitForSelector('#kbsay:not([hidden])');assert.equal(await page.textContent('#kbsay'),'Restored. 1 entry was missing here.');
  assert.equal(await page.textContent('#n'),'9');
  await page.context().close()});

step('the buttons of every window hold their words on the smallest phone',async()=>{
  const page=await open({...phone,viewport:{width:320,height:568}},{lang:'de'});await settle(page);
  const wide=()=>page.evaluate(()=>[...document.querySelectorAll('dialog[open] .main')].filter(b=>b.offsetWidth&&b.scrollWidth>b.clientWidth+1).map(b=>b.textContent));
  await page.locator('#envs .edit:not(.move)').first().click();assert.deepEqual(await wide(),[]);await page.keyboard.press('Escape');
  await page.click('#lgo');assert.deepEqual(await wide(),[]);
  await page.context().close()});

step('an app that is brought back finds the new version and says so',async()=>{
  const page=await open(phone,{workers:'allow'});
  await page.waitForFunction(()=>navigator.serviceWorker.controller);
  changed['plan.js']=await readFile(ROOT+'plan.js','utf8')+'\n// next version\n';
  try{
    await page.clock.setSystemTime(new Date(Date.parse(NOW)+11*60000));
    await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await page.waitForFunction(()=>/new version/.test(document.querySelector('#ttext').textContent),null,{timeout:15000,polling:200})}
  finally{delete changed['plan.js']}
  await page.context().close()});

// A budget that is connected to a made-up Dropbox. `files` are what the iPhone automation left in its folder.
const inDropbox=async(files,{data=sample(),lang='en',device=phone}={})=>{
  const page=await open(device,{data,lang}),box={text:JSON.stringify(data),n:1,files:files.map(([id,text,time])=>({id,text,time}))};
  const json=d=>({status:200,contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify(d)});
  await page.route(/dropboxapi\.com/,async r=>{
    const q=r.request(),u=q.url(),cors={'access-control-allow-origin':'*','access-control-allow-headers':'*, authorization, content-type, dropbox-api-arg','access-control-expose-headers':'*'};
    if(q.method()==='OPTIONS')return r.fulfill({status:200,headers:cors});
    const arg=JSON.parse(q.headers()['dropbox-api-arg']||'{}');
    if(u.endsWith('/list_folder'))return r.fulfill(json({entries:box.files.map(f=>({'.tag':'file',id:f.id,name:f.id+'.txt',size:f.text.length,rev:'1',client_modified:f.time,server_modified:f.time})),has_more:false}));
    if(u.endsWith('/delete_v2')){const id=JSON.parse(q.postData()).path;box.files=box.files.filter(f=>f.id!==id);return r.fulfill(json({}))}
    if(u.endsWith('/download')&&arg.path.startsWith('id:'))return r.fulfill({status:200,headers:cors,body:box.files.find(f=>f.id===arg.path).text});
    if(u.endsWith('/download'))return r.fulfill({status:200,headers:{...cors,'dropbox-api-result':JSON.stringify({rev:'r'+box.n})},body:box.text});
    if(u.endsWith('/upload')){box.text=q.postData();box.n++;return r.fulfill(json({}))}
    return r.abort()});
  await page.evaluate(()=>localStorage.setItem('cashwise:dropbox:v1',JSON.stringify({refreshToken:'r',accessToken:'t',expiresAt:9e15})));
  await page.reload();await page.waitForSelector('#envs .env');
  return{page,box}};

step('what was paid with Apple Pay arrives by itself and learns its envelope',async()=>{
  const{page,box}=await inDropbox([['id:1','€4,20\nBÄCKEREI KAMPS 812','2027-02-14T07:00:00Z'],['id:2','€31,70\nRewe','2027-02-13T17:00:00Z'],['id:3','€31,70\nREWE','2027-02-13T17:02:00Z'],['id:4','\nKiosk','2027-02-14T07:30:00Z']]);
  await page.waitForFunction(()=>document.querySelector('#taps')?.children.length===3);await settle(page);
  // Rewe is known and goes to its envelope; the same payment two minutes later asks
  const bought=async()=>Object.entries((await stored(page)).purchases).filter(([id,p])=>id.startsWith('pay-')&&!p.gone);
  assert.deepEqual((await bought()).map(([id,p])=>[id,p.cat,p.cents,p.date]),[['pay-2','groceries',3170,'2027-02-13']]);
  const row=t=>page.locator('#taps .buy',{hasText:t});
  assert.match(await row('REWE').textContent(),/already logged\?/);assert.match(await row('Kiosk').textContent(),/amount missing/);
  await page.waitForFunction(()=>true);assert.equal(box.files.length,0);
  // The new shop has to be told its envelope
  await row('KAMPS').click();assert.equal(await page.inputValue('#bamt'),'4,20');assert.equal(await page.inputValue('#bcat'),'');
  await page.click('#bgo');assert.match(await page.textContent('#berr'),/Choose an envelope/);
  await page.selectOption('#bcat','eating');await page.fill('#bwhat','Kamps');await page.click('#bgo');await settle(page);
  assert.equal((await bought()).length,2);assert.equal(await row('KAMPS').count(),0);
  // The twin is removed, and counts nowhere
  await row('REWE').click();assert.match(await page.textContent('#btwin'),/Same as Rewe, 31,70/);assert.equal(await page.textContent('#bdel'),'Already logged');
  await page.click('#bdel');await settle(page);assert.equal((await bought()).length,2);assert.equal(await page.locator('#taps .buy').count(),1);
  // The next visit to the learned shop, in another branch, sorts itself under the name it was given. Undo puts it back to ask
  box.files.push({id:'id:5',text:'€2,10\nBäckerei Kamps 77',time:'2027-02-14T08:30:00Z'});
  await page.evaluate(()=>document.querySelector('#drop').click());await page.click('#dgo');await page.click('#ddrop [data-x]');
  await page.waitForFunction(()=>/Kamps: 2,10/.test(document.querySelector('#ttext').textContent));
  await page.click('#tundo');await page.waitForFunction(()=>document.querySelector('#taps').children.length===2);await settle(page);
  assert.equal((await bought()).length,2);assert.equal(await page.locator('#taps .buy').count(),2,'it stays until someone chooses');
  // Typed by hand although the phone brought it: the window asks first
  await page.locator('#envs .tap').nth(1).click();await page.fill('#bamt','4,20');await page.click('#bgo');
  assert.match(await page.textContent('#berr'),/already brought 4,20\s€ from/);assert.equal(await page.evaluate(()=>document.querySelector('#dbuy').open),true);
  await page.click('#bgo');await settle(page);assert.equal(await page.evaluate(()=>document.querySelector('#dbuy').open),false);
  await page.context().close()});

step('the evening check-in lists payments without an envelope and comes back once one is sorted',async()=>{
  const{page}=await inDropbox([['id:1','€4,20\nKiosk','2027-02-14T07:00:00Z']]);
  await page.waitForFunction(()=>document.querySelector('#taps').children.length===1);await settle(page);
  await page.click('#more');await page.click('#check');
  assert.match(await page.locator('#chin .buy').textContent(),/Kiosk.*4,20/);
  await page.locator('#chin .buy').click();assert.equal(await page.inputValue('#bamt'),'4,20');
  await page.selectOption('#bcat','eating');await page.click('#bgo');await settle(page);
  assert.equal(await page.evaluate(()=>document.querySelector('#dcheck').open),true);
  assert.equal(await page.locator('#chin .buy').count(),0);assert.match(await page.textContent('#chlist'),/Kiosk/);
  await page.context().close()});

step('a purchase that waited and was paid by phone meanwhile is not counted twice unnoticed',async()=>{
  const data=sample();data.settings['wait:w1']={cat:'clothes',cents:12000,what:'Coat',at:Date.parse('2027-02-12T10:00:00Z'),t:1};
  data.purchases['pay-1']={cat:'clothes',cents:12000,what:'Mantelhaus',shop:'Mantelhaus',date:'2027-02-13',month:'2027-02',at:2,t:1};
  const page=await open(phone,{data}),n=async()=>Object.values((await stored(page)).purchases).filter(p=>p.cents===12000&&!p.gone).length;
  await page.locator('#waits .buy').click();await page.click('#wbuy');assert.match(await page.textContent('#werr'),/Mantelhaus came in by itself on 13/);assert.equal(await n(),1);
  await page.click('#wbuy');await settle(page);assert.equal(await n(),2);await page.context().close()});

step('a purchase typed in twice is not shown as a favourite yet',async()=>{
  const data=sample();for(const d of['11','12'])data.purchases['c'+d]={cat:'eating',cents:350,what:'Coffee',date:'2027-02-'+d,month:'2027-02',at:+d,t:1};
  const page=await open(phone,{data});await page.locator('#buys .buy',{hasText:'Coffee'}).first().click();assert.equal(await page.getAttribute('#bfav','aria-pressed'),'false');
  await page.click('#bfav');await page.click('#dbuy [data-x]');await settle(page);assert.match(await page.locator('#favs button').first().textContent(),/Coffee/);
  await page.context().close()});

step('a favourite is logged with one tap, and can be taken away',async()=>{
  const data=sample();for(const d of['10','11','12'])data.purchases['c'+d]={cat:'eating',cents:350,what:'Coffee',date:'2027-02-'+d,month:'2027-02',at:+d,t:1};
  const page=await open(phone,{data});await settle(page);
  const fav=page.locator('#favs button'),n=async()=>Object.values((await stored(page)).purchases).filter(p=>p.what==='Coffee'&&!p.gone).length;
  assert.match(await fav.first().getAttribute('aria-label'),/Log Coffee, 3,50\s€, from Eating out/);
  const count=await fav.count();
  await fav.first().dblclick();await settle(page);assert.equal(await n(),4,'a double tap logs it once');
  await page.click('#tundo');await settle(page);assert.equal(await n(),3);
  await page.locator('#buys .buy',{hasText:'Coffee'}).first().click();assert.equal(await page.getAttribute('#bfav','aria-pressed'),'true');
  await page.click('#bfav');await settle(page);assert.equal(await page.getAttribute('#bfav','aria-pressed'),'false');await page.click('#dbuy [data-x]');
  assert.equal(await fav.count(),count-1);
  await page.locator('#buys .buy',{hasText:'Bäcker'}).click();await page.click('#bfav');await page.click('#dbuy [data-x]');await settle(page);
  assert.match(await fav.first().textContent(),/Bäcker/);
  await page.context().close()});

step('a shop typed without an envelope brings the one it went to before',async()=>{
  const page=await open(phone);await settle(page);
  await page.click('#log');await page.fill('#bwhat','pizza');assert.equal(await page.inputValue('#bcat'),'eating');
  // One that was chosen stays
  await page.selectOption('#bcat','fun');await page.fill('#bwhat','Rewe');assert.equal(await page.inputValue('#bcat'),'fun');
  await page.context().close()});


const back=page=>page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
step('the tour opens by itself once, also with a budget already set up, and again from the foot of the page',async()=>{
  const page=await open(phone,{tour:true,evening:true,now:'2027-02-14T21:00:00+01:00'});await settle(page);
  assert.equal(await page.isVisible('#dtour'),true);assert.equal(await page.isVisible('#dcheck'),false,'one window at a time');
  const titles=[];for(let i=0;i<4;i++){titles.push(await page.textContent('#tt'));await page.click('#tgo')}
  assert.deepEqual(titles,['Tap the card to turn it over','Hold it to log a purchase','Drag it onto an envelope to pay','Swipe it for your other cards']);
  assert.equal(await page.isVisible('#dtour'),false);
  await page.reload();await page.waitForSelector('#envs .env');await settle(page);assert.equal(await page.isVisible('#dtour'),false);
  if(await page.isVisible('#dcheck'))await page.click('#dcheck [data-x]');
  await page.click('#tour');assert.equal(await page.textContent('#tt'),'Tap the card to turn it over');
  await page.click('#tskip');assert.equal(await page.isVisible('#dtour'),false);
  await page.context().close()});

step('the tour waits until the first envelopes are made, and skipping it is enough',async()=>{
  const page=await open(phone,{data:null,tour:true});await settle(page);assert.equal(await page.isVisible('#dtour'),false);
  await page.fill('#sa0','300');await page.click('#sgo');await page.waitForSelector('#dtour[open]');await page.click('#tskip');
  await back(page);await settle(page);assert.equal(await page.isVisible('#dtour'),false);
  await page.context().close()});

step('the check-in opens by itself once an evening and lists what was logged today',async()=>{
  const page=await open(phone,{evening:true,now:'2027-02-14T19:50:00+01:00'});await settle(page);assert.equal(await page.isVisible('#dcheck'),false);
  await page.clock.setSystemTime(new Date('2027-02-14T20:01:00+01:00'));await back(page);
  assert.equal(await page.isVisible('#dcheck'),true);assert.equal(await page.locator('#chlist .buy').count(),1);assert.match(await page.textContent('#chlist'),/Bäcker/);
  // Logging from it leads back to it, with the new purchase and a way to undo it
  await page.click('#chlog');assert.equal(await page.isVisible('#dcheck'),false);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'bamt');
  await page.fill('#bamt','4,50');await page.click('#bgo');await page.waitForSelector('#dcheck[open]');await settle(page);
  assert.equal(await page.locator('#chlist .buy').count(),2);assert.match(await page.textContent('#chsum'),/27,65/);
  await page.click('#tundo');await settle(page);assert.equal(await page.locator('#chlist .buy').count(),1);
  await page.click('#chlist .buy');assert.equal(await page.inputValue('#bamt'),'23,15');await page.click('#dbuy [data-x]');await page.waitForSelector('#dcheck[open]');
  await page.click('#chok');assert.match(await page.textContent('#ttext'),/Done for today/);
  // The note leaves the closed window with its close event, which comes a moment after the click
  await page.waitForSelector('#toast',{state:'visible',timeout:5000});
  await back(page);assert.equal(await page.isVisible('#dcheck'),false,'not twice an evening');
  await page.clock.setSystemTime(new Date('2027-02-15T20:30:00+01:00'));await back(page);assert.equal(await page.isVisible('#dcheck'),true);
  assert.match(await page.textContent('#chlist'),/Nothing logged today yet/);
  await page.selectOption('#chfrom','never');await page.click('#dcheck [data-x]');
  await page.clock.setSystemTime(new Date('2027-02-16T21:00:00+01:00'));await back(page);assert.equal(await page.isVisible('#dcheck'),false);
  // And by hand at any time, also from another month
  await page.click('#prev');await page.click('#more');await page.click('#check');assert.equal(await page.isVisible('#dcheck'),true);assert.match(await page.textContent('#mon'),/February/);
  await page.context().close()});

step('a look at the check-in in the morning does not take the place of the evening one',async()=>{
  const page=await open(phone,{evening:true,now:'2027-02-14T09:00:00+01:00'});await settle(page);await page.click('#more');await page.click('#check');await page.click('#chok');
  await page.clock.setSystemTime(new Date('2027-02-14T20:30:00+01:00'));await back(page);assert.equal(await page.isVisible('#dcheck'),true);
  // Left open overnight and closed at breakfast
  await page.clock.setSystemTime(new Date('2027-02-15T08:00:00+01:00'));await back(page);await page.click('#dcheck [data-x]');await settle(page);
  await page.clock.setSystemTime(new Date('2027-02-15T20:30:00+01:00'));await back(page);assert.equal(await page.isVisible('#dcheck'),true);
  await page.context().close()});

step('a purchase opened by its address is not covered by the check-in',async()=>{
  const page=await open(phone,{hash:'#purchase',evening:true,now:'2027-02-14T21:00:00+01:00'});await settle(page);
  assert.equal(await page.isVisible('#dbuy'),true);assert.equal(await page.isVisible('#dcheck'),false);
  await page.click('#dbuy [data-x]');await settle(page);assert.equal(await page.isVisible('#dcheck'),false);
  await page.context().close()});

step('the tour and the check-in fit on small phones, in German too',async()=>{
  for(const viewport of[{width:320,height:568},{width:375,height:667}]){
    const page=await open({...phone,viewport},{lang:'de',tour:true,evening:true,now:'2027-02-14T21:00:00+01:00'});await settle(page);
    const fits=()=>page.evaluate(()=>{const d=document.querySelector('dialog[open]'),h=d.querySelector('h2');return[d.scrollHeight<=d.clientHeight+1,d.scrollWidth<=d.clientWidth+1,h.scrollHeight<=h.clientHeight+1,[...d.querySelectorAll('.main')].every(b=>b.scrollWidth<=b.clientWidth+1)]});
    for(let i=0;i<4;i++){assert.deepEqual(await fits(),[true,true,true,true],viewport.width+' tour '+i);await page.click('#tgo')}
    await back(page);assert.equal(await page.isVisible('#dcheck'),true);assert.deepEqual(await fits(),[true,true,true,true],viewport.width+' check-in');
    await page.context().close()}});

// A made-up statement in the columns of a Sparkasse file
const statement=rows=>({name:'umsaetze.csv',mimeType:'text/csv',buffer:Buffer.from('"Auftragskonto";"Buchungstag";"Buchungstext";"Verwendungszweck";"Beguenstigter/Zahlungspflichtiger";"Betrag";"Waehrung";"Info"\r\n'+rows.map(([d,n,a,t='',i='Umsatz gebucht'])=>`"DE00";"${d}";"KARTENZAHLUNG";"${t}";"${n}";"${a}";"EUR";"${i}"\r\n`).join(''),'latin1')});
const LINES=[['13.02.27','Schuhhaus Muster','-49,99'],['12.02.27','PayPal Europe S.a.r.l. et Cie S.C.A','-12,99','1001/PP.1.PP/. Musikdienst, Ihr Einkauf bei Musikdienst'],['12.02.27','EDEKA MUSTERMANN//BERLIN/DE','-18,45'],['11.02.27','Online Buchladen GmbH','-34,90'],['10.02.27','Online Buchladen GmbH','-9,90'],['08.02.27','Edeka','-56,40'],['03.02.27','Hausverwaltung Muster','-950,00','Miete Februar'],['01.02.27','Arbeitgeber AG','2.600,00','Gehalt'],['14.02.27','Tankstelle','-60,00','','Umsatz vorgemerkt'],['30.12.26','Alter Laden','-5,00']];
const load=async(page,rows)=>{if(!await page.isVisible('#newinc'))await page.click('#more');await page.click('#bank');await page.setInputFiles('#bafile',Array.isArray(rows[0])?statement(rows):rows);await page.waitForFunction(()=>!document.querySelector('#baout').hidden||document.querySelector('#balist li'))};
const fromBank=async page=>Object.entries((await stored(page)).purchases).filter(([id,r])=>id.startsWith('bank-')&&!r.gone).map(([,r])=>[r.what,r.cat,r.cents]).sort();

step('a bank statement brings only what is missing, once, and can be undone',async()=>{
  const page=await open(phone);await load(page,LINES);
  const picks=()=>page.locator('#balist select').evaluateAll(l=>l.map(s=>[s.parentNode.querySelector('span').textContent,s.value]));
  assert.deepEqual(await picks(),[['Musikdienst',''],['Online Buchladen',''],['Online Buchladen',''],['Edeka Mustermann','groceries'],['Schuhhaus Muster','out'],['Hausverwaltung Muster','out']]);
  assert.match(await page.textContent('#baout'),/1 already in Cashwise, 1 with money coming in, 1 not booked yet, 1 from before January 2027/);
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/en.png'});
  await page.locator('#balist select').nth(1).selectOption('fun');assert.equal((await picks())[2][1],'fun');
  assert.match(await page.textContent('#bago'),/Take in 3 purchases/);assert.match(await page.textContent('#basay'),/1 without an envelope/);
  await page.click('#bago');await settle(page);
  const three=[['Edeka Mustermann','groceries',1845],['Online Buchladen','fun',3490],['Online Buchladen','fun',990]];assert.deepEqual(await fromBank(page),three);
  // The same file again: only what was left open is asked, and what was left out is not
  await load(page,LINES);assert.deepEqual(await picks(),[['Musikdienst','']]);await page.click('#dbank [data-x]');
  await page.click('#tundo');await settle(page);assert.deepEqual(await fromBank(page),[]);
  await load(page,LINES);assert.equal((await picks()).length,6);
  await page.context().close()});

step('ING and Trade Republic are read together, and own transfers and securities stay out',async()=>{
  const csv=(name,text)=>({name,mimeType:'text/csv',buffer:Buffer.from(text,'latin1')});
  const ing=csv('ing.csv','Umsatzanzeige;Datei erstellt am: 14.02.2027\n\nIBAN;DE00 1111 2222 3333 4444 55\nKunde;Erika Beispiel\n\nBuchung;Wertstellungsdatum;Auftraggeber/Empfänger;Buchungstext;Verwendungszweck;Saldo;Währung;Betrag;Währung\n'+[['11.02.2027','VISA BAECKEREI KRUME','NR XXXX 1234 MUSTERSTADT DE KAUFUMSATZ 09.02 4.20 123456 ARN000','-4,20'],['05.02.2027','Trade Republic Bank GmbH','Sparen','-400,00'],['04.02.2027','Stromwerk AG','Abschlag','-85,00']].map(([d,n,t,a])=>`${d};${d};${n};Lastschrift;${t};900,00;EUR;${a};EUR\n`).join(''));
  const q=r=>r.map(c=>`"${c}"`).join(',')+'\n',row=(d,c,t,n,a,x='')=>q([d+'T10:00:00Z',d,'DEFAULT',c,t,'',n,'','','',a,'','','EUR','','','',x,'id'+a,'','','','']);
  const tr=csv('tr.csv',q('datetime,date,account_type,category,type,asset_class,name,symbol,shares,price,amount,fee,tax,currency,original_amount,original_currency,fx_rate,description,transaction_id,counterparty_name,counterparty_iban,payment_reference,mcc_code'.split(','))+row('2027-02-10','CASH','CARD_TRANSACTION','Edeka Nord','-21.500000')+row('2027-02-05','CASH','TRANSFER_INBOUND','','400.000000','Incoming transfer from Erika Beispiel')+row('2027-02-06','TRADING','BUY','World ETF','-400.000000'));
  const page=await open(phone,{lang:'de'});await load(page,[ing,tr]);
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/both.png'});
  assert.deepEqual(await page.locator('#balist li').evaluateAll(l=>l.map(x=>[x.querySelector('span').textContent,x.querySelector('small').textContent,x.querySelector('select').value])),[['Baeckerei Krume','09.02.',''],['Edeka Nord','10.02.','groceries'],['Stromwerk','04.02., Fixkosten Electricity?','out']]);
  assert.match(await page.textContent('#baout'),/2 zwischen deinen Konten, 1 für Wertpapiere/);
  await page.click('#bago');await settle(page);assert.deepEqual(await fromBank(page),[['Edeka Nord','groceries',2150]]);
  assert.ok(!JSON.stringify(await stored(page)).includes('Beispiel'));await page.context().close()});

step('a purchase the bank brought stays away once it is deleted, and typing it in asks',async()=>{
  const page=await open(phone);await load(page,[['12.02.27','Edeka Muster','-18,45']]);await page.click('#bago');await settle(page);
  await page.click('#log');await page.fill('#bamt','18,45');await page.fill('#bdate','2027-02-11');await page.click('#bgo');
  assert.match(await page.textContent('#berr'),/bank statement already brought/);await page.click('#dbuy [data-x]');
  await page.locator('#buys .buy',{hasText:'Edeka Muster'}).click();await page.click('#bdel');await settle(page);
  await load(page,[['12.02.27','Edeka Muster','-18,45']]);assert.equal(await page.locator('#balist li').count(),0);assert.match(await page.textContent('#basay'),/Nothing new/);
  await page.context().close()});

step('what the bank brought stays away when its envelope is deleted, and comes back with it',async()=>{
  const page=await open(phone),row=[['12.02.27','Zoo Muster','-18,45']];await load(page,row);await page.locator('#balist select').selectOption('fun');await page.click('#bago');await settle(page);
  await page.locator('#envs .env',{hasText:'Fun'}).locator('.edit:not(.move)').click();await page.click('#edel');await page.click('#edel');await settle(page);
  const notes=async()=>Object.entries((await stored(page)).settings).filter(([id,r])=>id.startsWith('bank:')&&!r.gone).length;
  assert.deepEqual([await fromBank(page),await notes()],[[],1]);
  await page.click('#tundo');await settle(page);assert.deepEqual([await fromBank(page),await notes()],[[['Zoo Muster','fun',1845]],0]);
  await page.locator('#envs .env',{hasText:'Fun'}).locator('.edit:not(.move)').click();await page.click('#edel');await page.click('#edel');await settle(page);
  await load(page,row);assert.equal(await page.locator('#balist li').count(),0);await page.context().close()});

step('another file is refused, and the statement window fits small phones in German',async()=>{
  for(const viewport of[{width:320,height:568},{width:390,height:664}]){
    const page=await open({...phone,viewport},{lang:'de'});await page.click('#more');await page.click('#bank');
    if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/start-${viewport.width}.png`});
    await page.setInputFiles('#bafile',{name:'x.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.7')});await page.waitForSelector('#baerr:not([hidden])');
    await page.click('#dbank [data-x]');await load(page,LINES);
    if(process.env.SHOTS)await page.screenshot({path:`${process.env.SHOTS}/de-${viewport.width}.png`});
    const fits=await page.evaluate(()=>{const d=document.querySelector('#dbank'),l=document.querySelector('#baroll'),b=document.querySelector('#bago').getBoundingClientRect();return[d.scrollWidth<=d.clientWidth+1,l.scrollWidth<=l.clientWidth+1,d.scrollHeight<=d.clientHeight+1,b.bottom<=innerHeight,l.clientHeight>150]});
    assert.deepEqual(fits,[true,true,true,true,true],String(viewport.width));await page.context().close()}});

const invCard=async page=>{await page.click('#deck button.inv');await settle(page)};
const stocksOf=async page=>Object.entries((await stored(page)).settings).filter(([k,v])=>k.startsWith('move:')&&v.to==='stock'&&!v.gone).map(([,v])=>v);
step('a stock bought now and then counts as invested, falls into the pot, and leaves the plan alone',async()=>{
  const page=await open(phone);await settle(page);await invCard(page);
  await page.click('#newstock');assert.equal(await page.evaluate(()=>document.activeElement.id),'yamt');
  await page.fill('#yamt','325,50');await page.fill('#ywhat','Muster AG');assert.match(await page.textContent('#yfut'),/about 864\s€ in 20 years/);
  await page.click('#ygo');await page.waitForSelector('.drop svg');assert.equal(await page.locator('.drop i').count(),5,'its notes and its coin');
  await page.waitForFunction(()=>{const r=document.querySelector('#plant').getBoundingClientRect();return r.top+r.height*.78<innerHeight-40});
  await page.waitForFunction(()=>!document.querySelector('.drop'));await settle(page);
  assert.match(await page.textContent('#gworth'),/725,50/);assert.match(await page.textContent('#sub3'),/400\s€ to send in February/);
  assert.match(await page.textContent('#facts'),/Stocks bought in February325,50/);assert.match(await page.textContent('#moved'),/On top of the plan\s*Muster AG bought on 14\/02325,50/);
  assert.deepEqual((await stored(page)).settings.invest.sent,{'2027-01':40000});
  // Nothing left an envelope, so the silver card neither lists it nor changes
  await page.click('#deck button');await settle(page);assert.equal(await page.locator('#total number-flow').evaluate(e=>e.value),473.44);assert.doesNotMatch(await page.textContent('#moved'),/Muster/);
  assert.match(await page.textContent('.slide.spend .glance'),/of 725,50\s€ invested/);
  // Ticking off the month counts the plan only
  await invCard(page);await page.click('#ivgo2');await page.waitForFunction(()=>!document.querySelector('.drop'));await settle(page);
  assert.equal((await stored(page)).settings.invest.sent['2027-02'],40000);assert.match(await page.textContent('#gworth'),/1\.125,50/);
  await page.locator('#moves .buy').click();await page.click('#ydel');await settle(page);assert.equal((await stocksOf(page)).length,0);
  await page.click('#tundo');await settle(page);assert.equal((await stocksOf(page))[0].cents,32550);
  await page.context().close()});

step('a stock can be paid from an envelope, or with money that waited to be invested',async()=>{
  const data=sample();data.settings['move:w']={from:'groceries',to:'invest',cents:6000,month:'2027-02',at:9,t:1};
  const page=await open(phone,{data});await settle(page);await invCard(page);
  await page.click('#newstock');assert.match(await page.textContent('#yhint'),/60\s€ still waits/);
  await page.fill('#yamt','60');await page.selectOption('#yfrom','invest');assert.equal(await page.isVisible('#yhint'),false);
  await page.click('#ygo');await settle(page);assert.match(await page.textContent('#sub3'),/^400\s€ to send/);
  await page.waitForFunction(()=>!document.querySelector('.drop'));
  await page.click('#newstock');await page.fill('#yamt','500');await page.selectOption('#yfrom','groceries');await page.click('#ygo');assert.match(await page.textContent('#yerr'),/only 118,43\s€ left in Groceries/);
  await page.fill('#yamt','100');await page.fill('#ydate','2027-02-20');await page.click('#ygo');assert.match(await page.textContent('#yerr'),/not one ahead/);
  await page.fill('#ydate','2027-02-13');await page.selectOption('#yfrom','groceries');await page.click('#ygo');await settle(page);
  await page.click('#deck button');await settle(page);assert.match(await page.locator('#envs .tap').first().getAttribute('aria-label'),/18,43/);
  assert.match(await page.textContent('#moves'),/Stock bought on 13\/02, from Groceries100,00/);
  await page.locator('#moves .buy',{hasText:'from Groceries'}).click();await page.fill('#yamt','110');await page.click('#ygo');await settle(page);
  assert.match(await page.locator('#envs .tap').first().getAttribute('aria-label'),/8,43/);
  await page.context().close()});

step('a bank statement does not count a stock again, in whichever order they come',async()=>{
  const page=await open(phone);await settle(page);await invCard(page);
  await page.click('#newstock');await page.fill('#yamt','325,50');await page.fill('#ywhat','Muster AG');await page.click('#ygo');await settle(page);await page.waitForFunction(()=>!document.querySelector('.drop'));
  await page.click('#deck button');await page.click('#more');await load(page,[['14.02.27','Broker Beispiel','-325,50'],['12.02.27','Edeka Muster','-18,45']]);
  assert.match(await page.textContent('#balist'),/Broker Beispiel325,50.*Muster AG, bought on 14\/02\?/);assert.equal(await page.locator('#balist li',{hasText:'Broker'}).locator('select').inputValue(),'out');
  // The other way round: spending the statement brought is noticed when the stock is added
  await page.locator('#balist li',{hasText:'Edeka'}).locator('select').selectOption('groceries');await page.click('#bago');await settle(page);
  await invCard(page);await page.click('#newstock');await page.fill('#yamt','18,45');await page.fill('#ydate','2027-02-12');await page.click('#ygo');
  assert.match(await page.textContent('#yerr'),/already brought 18,45\s€ as spending/);await page.click('#ygo');await settle(page);assert.equal((await stocksOf(page)).length,2);
  await page.context().close()});

step('the stock window and its button fit small phones, in both languages',async()=>{
  await Promise.all(['en','de'].map(async lang=>{
    const page=await open({...phone,viewport:{width:320,height:700}},{lang});await settle(page);await invCard(page);
    const b=await page.evaluate(()=>['ivgo2','newstock','newinv'].map(i=>document.getElementById(i).getBoundingClientRect()).map(r=>[r.left,r.right,r.top]));
    for(let i=1;i<3;i++)assert.ok(b[i][0]>=b[i-1][1]||b[i][2]>b[i-1][2]+30,'the buttons do not touch');
    await page.click('#newstock');await page.fill('#yamt','1250');await page.setViewportSize({width:320,height:340});await page.waitForTimeout(300);
    assert.ok(await page.evaluate(()=>{const d=document.querySelector('#dstock');return d.scrollHeight<=d.clientHeight&&d.scrollWidth<=d.clientWidth}),lang);
    await page.context().close()}))});

// `smoke.mjs 2/4` runs the second of four parts, so that the parts can run side by side; words run the steps whose name has them
const pick=process.argv[2]||'',part=pick.match(/^(\d+)\/(\d+)$/);
let failed=0;
for(const[name,fn]of steps.filter(([name],i)=>part?i%part[2]===part[1]-1:name.includes(pick))){
  problems.length=0;
  try{await fn();assert.deepEqual(problems,[]);console.log('ok   '+name)}
  catch(e){failed++;console.log('FAIL '+name+'\n     '+String(e.message).split('\n').join('\n     '))}}
await browser.close();server.close();
process.exit(failed?1:0);

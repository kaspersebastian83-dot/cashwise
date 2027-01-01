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
const TYPES={html:'text/html',js:'text/javascript',json:'application/json',webmanifest:'application/manifest+json',png:'image/png',svg:'image/svg+xml'};
const server=createServer(async(q,r)=>{
  const path=new URL(q.url,'http://x').pathname.replace(/\/$/,'/index.html');
  try{const body=await readFile(ROOT+path.slice(1));r.writeHead(200,{'content-type':TYPES[path.split('.').pop()]||'application/octet-stream','cache-control':'no-cache'});r.end(body)}
  catch{r.writeHead(404);r.end()}});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const URL_=`http://127.0.0.1:${server.address().port}/`;
const browser=await chromium.launch();
const problems=[];
async function open(device,{data=sample(),locale='de-DE'}={}){
  const context=await browser.newContext({...device,locale,timezoneId:'Europe/Berlin',serviceWorkers:'block',acceptDownloads:true});
  const page=await context.newPage();
  await page.clock.install({time:new Date(NOW)});
  page.on('pageerror',e=>problems.push('Error on the page: '+e.message));
  page.on('console',m=>{if(m.type()==='error')problems.push('Console: '+m.text())});
  if(data)await page.addInitScript(d=>{if(!localStorage.getItem('cashwise:data:v1'))localStorage.setItem('cashwise:data:v1',d)},JSON.stringify(data));
  await page.goto(URL_);await page.waitForSelector(data?'#envs .env':'#rows input');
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

step('the first visit offers the starting categories',async()=>{
  const page=await open(phone,{data:null});
  assert.equal(await page.locator('#rows .row').count(),6);
  await page.fill('#sa0','400');await page.click('#sgo');await page.waitForSelector('#envs .env');
  assert.equal(await page.locator('#envs .env').count(),1);
  await page.context().close()});

let failed=0;
for(const[name,fn]of steps){
  problems.length=0;
  try{await fn();assert.deepEqual(problems,[]);console.log('ok   '+name)}
  catch(e){failed++;console.log('FAIL '+name+'\n     '+String(e.message).split('\n').join('\n     '))}}
await browser.close();server.close();
process.exit(failed?1:0);

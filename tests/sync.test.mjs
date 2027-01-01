import test from 'node:test';
import assert from 'node:assert/strict';
import {createDropbox,createStore,merge,parseFile,serialize,syncOnce,takePaid} from '../sync.js';

const memory=()=>{const m=new Map;return{getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)}};
let clock=1000;
const device=()=>createStore({storage:memory(),now:()=>++clock});
// One file with versions, behaving like Dropbox's "update only if still at this rev"
const cloud=()=>({text:null,n:0,async download(){return this.text===null?null:{text:this.text,rev:'r'+this.n}},
  async upload(text,rev){if((this.text===null?undefined:'r'+this.n)!==rev)throw Object.assign(new Error,{kind:'conflict'});this.text=text;this.n++}});
const env=(name,c=40000)=>({name,budgets:{'2027-01':c},order:1,tint:0});
const buy=(cents,cat='food')=>({cat,cents,what:'Käse',date:'2027-01-01',month:'2027-01',at:1});
const names=async s=>(await s.collection('envelopes').get()).docs.map(d=>d.data().name).sort();
const cents=async s=>(await s.collection('purchases').get()).docs.map(d=>d.data().cents).sort((a,b)=>a-b);

test('two devices with their own entries end up with all of them',async()=>{
  const a=device(),b=device(),c=cloud();
  await a.collection('envelopes').doc('food').set(env('Food'));await a.collection('purchases').doc('p1').set(buy(100));
  await b.collection('purchases').doc('p2').set(buy(200));
  await syncOnce(a,c);await syncOnce(b,c);await syncOnce(a,c);
  assert.deepEqual(await cents(a),[100,200]);assert.deepEqual(await cents(b),[100,200]);assert.deepEqual(await names(b),['Food']);
  const n=c.n;await syncOnce(a,c);await syncOnce(b,c);assert.equal(c.n,n,'nothing changed, nothing uploaded');
});
test('a deletion travels, and undo brings the entry back everywhere',async()=>{
  const a=device(),b=device(),c=cloud(),p=a.collection('purchases').doc('p1');
  await p.set(buy(100));await syncOnce(a,c);await syncOnce(b,c);
  await p.delete();await syncOnce(a,c);await syncOnce(b,c);assert.deepEqual(await cents(b),[]);
  await p.set(buy(100));await syncOnce(a,c);await syncOnce(b,c);assert.deepEqual(await cents(b),[100]);
});
test('the later edit wins on both devices, whoever syncs first',async()=>{
  const a=device(),b=device(),c=cloud();
  await a.collection('purchases').doc('p').set(buy(100));await syncOnce(a,c);await syncOnce(b,c);
  await a.collection('purchases').doc('p').set(buy(300));await b.collection('purchases').doc('p').set(buy(500));
  await syncOnce(b,c);await syncOnce(a,c);await syncOnce(b,c);
  assert.deepEqual(await cents(a),[500]);assert.deepEqual(await cents(b),[500]);
});
test('a restored backup brings back what was deleted since, on every device and for good',async()=>{
  const a=device(),b=device(),c=cloud(),p=s=>s.collection('purchases'),w=s=>s.collection('waits');
  await p(a).doc('p1').set(buy(100));await p(a).doc('p2').set(buy(200));await w(a).doc('w1').set({cat:'food',cents:700,what:'',at:1});await w(a).doc('w2').set({cat:'food',cents:800,what:'',at:1});
  await a.collection('envelopes').doc('food').set(env('Food'));
  const file=parseFile(serialize(a.read()));await syncOnce(a,c);await syncOnce(b,c);
  // Since then: an envelope and a purchase deleted, one edited, one added, one waiting purchase bought and one dropped
  await a.collection('envelopes').doc('food').delete();await p(b).doc('p1').delete();await p(a).doc('p2').set(buy(250));await p(a).doc('p3').set(buy(300));
  await p(a).doc('w1').set(buy(700));await w(a).doc('w1').delete();await w(a).doc('w2').delete();
  await syncOnce(a,c);await syncOnce(b,c);await syncOnce(a,c);assert.deepEqual(await cents(a),[250,300,700]);
  a.restore(file);
  for(const s of[a,b,a,b])await syncOnce(s,c);
  for(const s of[a,b]){assert.deepEqual(await cents(s),[100,250,300,700]);assert.deepEqual(await names(s),['Food']);
    assert.deepEqual((await w(s).get()).docs.map(d=>d.id),['w2'],'what was bought does not wait again')}
  const was=serialize(a.read());a.restore(file);assert.equal(serialize(a.read()),was,'a second time changes nothing');
});
test('a wiped device gets everything back and deletes nothing',async()=>{
  const a=device(),c=cloud();await a.collection('purchases').doc('p').set(buy(100));await syncOnce(a,c);
  const wiped=device();await syncOnce(wiped,c);assert.deepEqual(await cents(wiped),[100]);
});
test('another device writing in between is merged, not overwritten',async()=>{
  const a=device(),b=device(),c=cloud();
  await a.collection('purchases').doc('p1').set(buy(100));await b.collection('purchases').doc('p2').set(buy(200));
  const real=c.upload;let first=true;
  c.upload=async function(t,r){if(first){first=false;await syncOnce(b,this)}return real.call(this,t,r)};
  await syncOnce(a,c);assert.equal(Object.keys(parseFile(c.text).purchases).length,2);assert.deepEqual(await cents(a),[100,200]);
});
test('an entry made while the file downloads is kept',async()=>{
  const a=device(),c=cloud();await a.collection('purchases').doc('p1').set(buy(100));await syncOnce(a,c);
  const real=c.download;c.download=async function(){const f=await real.call(this);await a.collection('purchases').doc('p2').set(buy(200));this.download=real;return f};
  await syncOnce(a,c);assert.deepEqual(await cents(a),[100,200]);assert.equal(Object.keys(parseFile(c.text).purchases).length,2);
});
test('a file that is not a Cashwise budget is left alone',async()=>{
  for(const text of['','{}','[]','{"v":2,"envelopes":{},"purchases":{},"settings":{}}','{"v":1,"envelopes":{},"purchases":{"p":{"t":1,"cents":"5"}},"settings":{}}']){
    const a=device(),c=cloud();c.text=text;await a.collection('purchases').doc('p').set(buy(1));
    await assert.rejects(syncOnce(a,c),{kind:'unreadable'});assert.equal(c.text,text);assert.deepEqual(await cents(a),[1]);
  }
});
test('merging gives the same result in either direction, also at the same time',()=>{
  const d=(c,t)=>({v:1,envelopes:{},purchases:{p:{...buy(c),t}},settings:{}});
  for(const[x,y]of[[d(1,5),d(2,5)],[d(1,5),d(2,6)]])assert.equal(serialize(merge(x,y)),serialize(merge(y,x)));
});
test('a full browser reports it and keeps the old data',async()=>{
  const storage=memory(),s=createStore({storage});await s.collection('purchases').doc('p').set(buy(1));
  storage.setItem=()=>{throw new Error('full')};
  await assert.rejects(s.collection('purchases').doc('q').set(buy(2)),{code:'quota_exceeded'});assert.deepEqual(await cents(s),[1]);
});

const rent=(cents=90000)=>({what:'Rent',at:1,terms:{'2027-01':{cat:'home',cents}}});
const costs=async s=>(await s.collection('recurring').get()).docs.map(d=>[d.id,d.data()]);
test('a recurring cost stays one record however often two devices sync',async()=>{
  const a=device(),b=device(),c=cloud();
  await a.collection('recurring').doc('r').set(rent());
  for(let i=0;i<3;i++){await syncOnce(a,c);await syncOnce(b,c)}
  assert.deepEqual(await costs(a),[['r',rent()]]);assert.deepEqual(await costs(b),[['r',rent()]]);
  await b.collection('recurring').doc('r').set(rent(95000));await syncOnce(b,c);await syncOnce(a,c);
  assert.deepEqual(await costs(a),[['r',rent(95000)]]);
  await a.collection('recurring').doc('r').delete();await syncOnce(a,c);await syncOnce(b,c);assert.deepEqual(await costs(b),[]);
});
test('a file from before recurring costs is read, and the currency stays separate',async()=>{
  const a=device(),c=cloud();c.text='{"v":1,"envelopes":{},"purchases":{},"settings":{"main":{"currency":"EUR","t":5}}}';
  await syncOnce(a,c);assert.deepEqual(await costs(a),[]);
  await a.collection('recurring').doc('main').set(rent());
  let main;a.collection('settings').doc('main').onSnapshot(s=>main=s.data());await new Promise(r=>setTimeout(r));
  assert.deepEqual(main,{currency:'EUR'});assert.equal((await costs(a)).length,1);
});
// A device still running the version without recurring costs only merges these three lists
test('recurring costs live where the earlier version keeps them when it syncs',async()=>{
  const a=device(),c=cloud();await a.collection('recurring').doc('r').set(rent());await syncOnce(a,c);
  const d=JSON.parse(c.text);assert.deepEqual(Object.keys(d).sort(),['envelopes','purchases','settings','v']);assert.ok(d.settings['recurring:r']);
});
test('a damaged recurring cost makes the file unreadable instead of counting wrong',()=>{
  const f=r=>JSON.stringify({v:1,envelopes:{},purchases:{},settings:{'recurring:r':{...r,t:1}}});
  parseFile(f(rent()));parseFile(f({gone:true}));
  for(const bad of[{what:'Rent'},{...rent(),terms:{jan:{cat:'h',cents:1}}},{...rent(),terms:{'2027-01':{cat:'h',cents:'1'}}},{...rent(),terms:{}}])assert.throws(()=>parseFile(f(bad)),{kind:'unreadable'});
});

const mv=(cents,o={})=>({from:'fun',to:'food',cents,month:'2027-01',at:1,...o});
const moves=async s=>(await s.collection('moves').get()).docs.map(d=>[d.id,d.data()]).sort();
test('a move arrives once and whole on every device, and so do its edit, deletion and undo',async()=>{
  const a=device(),b=device(),c=cloud(),both=async want=>{for(let i=0;i<2;i++){await syncOnce(a,c);await syncOnce(b,c)}for(const s of[a,b])assert.deepEqual(await moves(s),want)};
  await a.collection('moves').doc('m').set(mv(2000));await b.collection('moves').doc('n').set(mv(500));
  await both([['m',mv(2000)],['n',mv(500)]]);
  await b.collection('moves').doc('m').set(mv(1000));await both([['m',mv(1000)],['n',mv(500)]]);
  await a.collection('moves').doc('n').delete();await both([['m',mv(1000)]]);
  await a.collection('moves').doc('n').set(mv(500));await both([['m',mv(1000)],['n',mv(500)]]);
});
test('moves live where the earlier version keeps them, apart from recurring costs and the currency',async()=>{
  const a=device(),c=cloud();await a.collection('moves').doc('x').set(mv(1));await a.collection('recurring').doc('x').set(rent());await a.collection('settings').doc('main').set({currency:'EUR'});await syncOnce(a,c);
  const d=JSON.parse(c.text);assert.deepEqual(Object.keys(d).sort(),['envelopes','purchases','settings','v']);assert.deepEqual(Object.keys(d.settings).sort(),['main','move:x','recurring:x']);
  assert.equal((await moves(a)).length,1);assert.equal((await costs(a)).length,1);
});
test('a damaged move or goal makes the file unreadable instead of counting wrong',()=>{
  const f=(r,e)=>JSON.stringify({v:1,envelopes:e?{g:{...e,t:1}}:{},purchases:{},settings:r?{'move:m':{...r,t:1}}:{}});
  const goal={name:'Trip',budgets:{},goal:{cents:80000,since:'2027-01'}};
  parseFile(f(mv(1),goal));parseFile(f({gone:true}));
  for(const bad of[mv('1'),mv(1,{to:null}),mv(1,{from:undefined}),mv(1,{month:'jan'})])assert.throws(()=>parseFile(f(bad)),{kind:'unreadable'});
  for(const bad of[{...goal,goal:5},{...goal,goal:{cents:'8',since:'2027-01'}},{...goal,goal:{cents:8}}])assert.throws(()=>parseFile(f(null,bad)),{kind:'unreadable'});
});

const answer=(status,body,headers)=>new Response(typeof body==='string'?body:JSON.stringify(body),{status,headers});
function client(replies,tokens={refreshToken:'R',accessToken:'old',expiresAt:1e15}){
  const calls=[];
  return{calls,get tokens(){return tokens},api:createDropbox({loadTokens:()=>tokens,saveTokens:t=>{tokens=t},fetchImpl:async(url,o)=>{calls.push([url,o]);const r=replies.shift();if(r instanceof Error)throw r;return r}})};
}
test('an expired token is renewed once and the sign-in kept',async()=>{
  const c=client([answer(401,{error_summary:'expired_access_token/'}),answer(200,{access_token:'new',expires_in:14400}),answer(200,'hi',{'dropbox-api-result':'{"rev":"r1"}'})]);
  assert.deepEqual(await c.api.download(),{text:'hi',rev:'r1'});
  assert.equal(c.calls[2][1].headers.Authorization,'Bearer new');assert.equal(c.tokens.refreshToken,'R');
});
test('Dropbox answers turn into the right kind of problem',async()=>{
  assert.equal(await client([answer(409,{error_summary:'path/not_found/..'})]).api.download(),null);
  const kind=async r=>client([r]).api.upload('x','r1').then(()=>'',e=>e.kind);
  assert.equal(await kind(answer(409,{error_summary:'path/conflict/file/'})),'conflict');
  assert.equal(await kind(answer(409,{error_summary:'path/insufficient_space/'})),'full');
  assert.equal(await kind(answer(401,{error_summary:'missing_scope/'})),'scope');
  assert.equal(await kind(answer(503,'down')),'busy');assert.equal(await kind(new TypeError('failed')),'offline');
});

// ---- payments the iPhone automation leaves in the folder
const folder=(c,files)=>Object.assign(c,{files,async notes(){return this.files.map(f=>({...f}))},async remove(f){this.files=this.files.filter(x=>x.id!==f.id)}});
const taps=async s=>(await s.collection('taps').get()).docs.map(d=>({id:d.id,...d.data()}));
test('a payment from the phone arrives once, on every device, and its file goes',async()=>{
  const a=device(),b=device(),c=folder(cloud(),[{id:'id:1',rev:'1',at:500,text:'€3,50\nBäcker'},{id:'id:2',rev:'1',at:500,text:'my own notes'}]);
  const stuck=[...c.files];
  assert.equal(await takePaid(a,c),1);assert.deepEqual(c.files.map(f=>f.id),['id:2'],'a file that is something else stays');
  assert.deepEqual(await taps(a),[{id:'pay-1',paid:'€3,50',what:'Bäcker',at:500}]);
  assert.ok(parseFile(c.text).settings['tap:pay-1'],'in Dropbox before its file is deleted');
  // It gets its envelope on one device. The other one still finds the file and has not heard of that
  await a.collection('purchases').doc('pay-1').set(buy(350));await a.collection('taps').doc('pay-1').delete();await syncOnce(a,c);
  c.files=stuck;await takePaid(b,c);await syncOnce(a,c);
  for(const s of[a,b]){assert.deepEqual(await taps(s),[]);assert.deepEqual(await cents(s),[350])}
});
test('a file whose payment did not reach the budget in Dropbox is kept',async()=>{
  const a=device(),c=folder(cloud(),[{id:'id:1',rev:'1',at:500,text:'€3,50\nBäcker'}]);
  c.upload=async()=>{throw Object.assign(new Error,{kind:'offline'})};
  await assert.rejects(takePaid(a,c),{kind:'offline'});assert.equal(c.files.length,1);
});
test('the folder is read page by page, without the budget itself',async()=>{
  const calls=[],file=(id,name,size=20)=>({'.tag':'file',id,name,size,rev:'r'+id,client_modified:'2027-01-05T08:00:00Z',server_modified:'2027-01-05T08:01:00Z'});
  const json=d=>new Response(JSON.stringify(d));
  const d=createDropbox({loadTokens:()=>({refreshToken:'r',accessToken:'t',expiresAt:Infinity}),saveTokens(){},fetchImpl:async(url,o)=>{
    calls.push([url.split('/2/files/')[1],o]);
    if(url.endsWith('list_folder'))return json({entries:[file('id:a','5 Jan €3,50.txt'),file('id:b','cashwise-budget.json'),{'.tag':'folder',id:'id:f',name:'x'}],has_more:true,cursor:'c'});
    if(url.endsWith('continue'))return json({entries:[file('id:c','5 Jan €12.50'),file('id:d','photo.jpg',90000)],has_more:false});
    if(url.endsWith('download'))return new Response('€3,50\nBäcker');
    return json({})}});
  const notes=await d.notes();
  assert.deepEqual(notes.map(n=>n.id),['id:a','id:c']);assert.equal(notes[0].at,Date.parse('2027-01-05T08:00:00Z'));
  await d.remove(notes[0]);
  const last=calls.at(-1);assert.equal(last[0],'delete_v2');assert.deepEqual(JSON.parse(last[1].body),{path:'id:a',parent_rev:'rid:a'});
  assert.equal('Dropbox-API-Arg' in last[1].headers,false);
});

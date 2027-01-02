import{PAY,readFile}from'./wallet.js';

// Cashwise outside Claude: the budget is kept in this browser, and one file in the person's Dropbox
// keeps every device the same. The approach follows The Stacks (src/sync, src/core/dropbox-client.mjs).
//
// Every record carries `t`, the time of its last change, and a deleted one stays behind as {gone,t}.
// Two copies are merged record by record and the later change wins, so the order in which devices
// sync does not matter, and a device that lost its data never deletes anything elsewhere.

// The public key of Cashwise's own Dropbox app. It is an app name, not a password:
// signing in happens on dropbox.com, and the app can only reach its own folder.
const APP_KEY='pohgxkkyioqdudm';
const FILE_PATH='/cashwise-budget.json';
const DATA_KEY='cashwise:data:v1',TOKENS_KEY='cashwise:dropbox:v1',SIGN_IN_KEY='cashwise:dropboxSignIn:v1';
const SIGN_IN_MS=20*60000,CHANGE_DELAY_MS=1000,RECHECK_MS=180000,RETRY_MS=45000,QUIET_MS=15000;

// ---- the data and how two copies become one
const KINDS=['envelopes','purchases','settings'];
// Recurring costs, moves and carry-over choices are kept among the settings, under ids that start with these. The first version
// of this file merges only the three kinds above, so on a device still running it a fourth kind would get lost.
const RECURRING='recurring:',MOVE='move:',CARRY='carry:',WAIT='wait:',TAP='tap:',FAV='fav:',BANK='bank:';
const KEPT_IN_SETTINGS={recurring:RECURRING,moves:MOVE,carry:CARRY,waits:WAIT,taps:TAP,favs:FAV,banks:BANK};
const isObject=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const empty=()=>({v:1,envelopes:{},purchases:{},settings:{}});
const stable=v=>Array.isArray(v)?v.map(stable):isObject(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
export const serialize=data=>JSON.stringify(stable(data));

const GOOD={
  envelopes:r=>typeof r.name==='string'&&isObject(r.budgets)&&Object.entries(r.budgets).every(([m,c])=>/^\d{4}-\d\d$/.test(m)&&Number.isFinite(c))&&
    (r.rest===undefined||isObject(r.rest)&&Object.entries(r.rest).every(([m,to])=>/^\d{4}-\d\d$/.test(m)&&typeof to==='string'))&&
    (r.goal===undefined||isObject(r.goal)&&Number.isFinite(r.goal.cents)&&/^\d{4}-\d\d$/.test(r.goal.since)),
  purchases:r=>Number.isFinite(r.cents)&&typeof r.cat==='string'&&typeof r.what==='string'&&/^\d{4}-\d\d-\d\d$/.test(r.date)&&r.month===r.date.slice(0,7),
  settings:(r,id)=>id.startsWith(MOVE)?typeof r.from==='string'&&typeof r.to==='string'&&Number.isFinite(r.cents)&&/^\d{4}-\d\d$/.test(r.month):
    id.startsWith(CARRY)?typeof r.cat==='string'&&typeof r.to==='string'&&/^\d{4}-\d\d$/.test(r.month)&&(r.cents===undefined||Number.isFinite(r.cents)):
    id.startsWith(TAP)?typeof r.paid==='string'&&typeof r.what==='string'&&Number.isFinite(r.at):
    id.startsWith(FAV)?typeof r.cat==='string'&&typeof r.what==='string'&&Number.isFinite(r.cents):
    !id.startsWith(RECURRING)||typeof r.what==='string'&&isObject(r.terms)&&Object.keys(r.terms).length>0&&
    Object.entries(r.terms).every(([m,t])=>/^\d{4}-\d\d$/.test(m)&&isObject(t)&&typeof t.cat==='string'&&Number.isFinite(t.cents))
};
// Anything unexpected is refused as a whole. Skipping a record here would delete it from the file.
export function parseFile(text){
  let data;try{data=JSON.parse(text)}catch{}
  const ok=isObject(data)&&data.v===1&&KINDS.every(k=>isObject(data[k])&&Object.entries(data[k]).every(([id,r])=>isObject(r)&&Number.isFinite(r.t)&&(r.gone===true||GOOD[k](r,id))));
  if(!ok)throw Object.assign(new Error('The file is not a Cashwise budget this version can read'),{kind:'unreadable'});
  return data;
}
export function merge(a,b){
  const out=empty();
  for(const kind of KINDS)for(const id of new Set([...Object.keys(a[kind]),...Object.keys(b[kind])])){
    const x=a[kind][id],y=b[kind][id];
    // The same time on both sides is settled by content, so that every device picks the same one.
    out[kind][id]=!x?y:!y?x:x.t!==y.t?(x.t>y.t?x:y):serialize(x)>=serialize(y)?x:y;
  }
  return out;
}

// The budget in this browser, behind the same calls the page uses for Claude's database.
export function createStore({storage=globalThis.localStorage,now=()=>Date.now(),onChange=()=>{}}={}){
  const watchers=new Set;
  // Read from storage every time: another tab may have saved in between.
  function read(){
    const text=storage.getItem(DATA_KEY);if(!text)return empty();
    return parseFile(text);
  }
  function write(data){
    try{storage.setItem(DATA_KEY,serialize(data))}
    catch(cause){throw Object.assign(new Error('This browser has no room left',{cause}),{kind:'unsaved',code:'quota_exceeded'})}
    emit();
  }
  const emit=()=>{for(const w of[...watchers])w()};
  const change=(kind,id,value)=>{const d=read();d[kind][id]={...value,t:Math.max(now(),(d[kind][id]?.t||0)+1)};write(d);onChange()};
  const strip=({t,...r})=>r;
  function watch(snap,next,fail){
    let on=true;
    const w=()=>{if(!on)return;let s;try{s=snap()}catch(e){fail?.(e);return}next(s)};
    watchers.add(w);queueMicrotask(w);
    return()=>{on=false;watchers.delete(w)};
  }
  function collection(name){
    const prefix=KEPT_IN_SETTINGS[name]||'',kind=prefix?'settings':name;
    const query=keep=>{
      const snap=()=>({metadata:{fromCache:false},docs:Object.entries(read()[kind]).filter(([id,r])=>id.startsWith(prefix)&&!r.gone&&keep(r)).map(([id,r])=>({id:id.slice(prefix.length),data:()=>strip(r)}))});
      return{get:async()=>snap(),onSnapshot:(next,fail)=>watch(snap,next,fail)};
    };
    return{...query(()=>true),
      where:(field,op,value)=>{if(op!=='==')throw new Error('Only == is supported');return query(r=>r[field]===value)},
      doc:(id=crypto.randomUUID())=>({id,
        set:async value=>change(kind,prefix+id,value),
        delete:async()=>change(kind,prefix+id,{gone:true}),
        onSnapshot:(next,fail)=>watch(()=>{const r=read()[kind][prefix+id];return{data:()=>r&&!r.gone?strip(r):undefined}},next,fail)})};
  }
  return{collection,read,emit,
    // Takes in another copy. Returns the result, merged from what is stored at this very moment.
    adopt(other){const mine=read(),both=merge(mine,other);if(serialize(both)!==serialize(mine))write(both);return both},
    // Takes in a backup: as adopt(), but what was deleted since comes back. It counts as changed now, so that the
    // deletion, here and on other devices, is the older change. A waiting purchase that was decided since, or a payment
    // that got its envelope, stays away: what was decided is a purchase or a move with its id.
    restore(file){
      const mine=read(),both=merge(mine,file),at=now();
      for(const kind of KINDS)for(const[id,r]of Object.entries(file[kind])){
        if(r.gone||!both[kind][id].gone)continue;
        const own=id.startsWith(WAIT)?id.slice(WAIT.length):id.startsWith(TAP)&&id.slice(TAP.length);
        if(own&&[both.purchases[own],both.settings[MOVE+own]].some(x=>x&&!x.gone))continue;
        both[kind][id]={...r,t:Math.max(at,both[kind][id].t+1)}}
      if(serialize(both)!==serialize(mine)){write(both);onChange()}
      return both}};
}

// ---- the small part of the Dropbox API this needs: sign-in without a server (PKCE) and one file
const AUTHORIZE_URL='https://www.dropbox.com/oauth2/authorize',TOKEN_URL='https://api.dropboxapi.com/oauth2/token',REVOKE_URL='https://api.dropboxapi.com/2/auth/token/revoke';
const DOWNLOAD_URL='https://content.dropboxapi.com/2/files/download',UPLOAD_URL='https://content.dropboxapi.com/2/files/upload';
const LIST_URL='https://api.dropboxapi.com/2/files/list_folder',DELETE_URL='https://api.dropboxapi.com/2/files/delete_v2';

// kind: 'auth' (sign in again), 'scope' (the Dropbox app lacks a permission), 'conflict' (the file
// changed first), 'not_found', 'offline', 'busy' (try later), 'full' (no space in the Dropbox), 'other'.
class DropboxError extends Error{constructor(kind,message){super(message||kind);this.kind=kind}}
const base64Url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const randomToken=n=>base64Url(crypto.getRandomValues(new Uint8Array(n)));

export function createDropbox({fetchImpl=(...a)=>globalThis.fetch(...a),loadTokens,saveTokens,now=()=>Date.now()}){
  async function send(url,options){try{return await fetchImpl(url,options)}catch(e){throw new DropboxError('offline',e?.message)}}
  async function readError(response){
    const text=await response.text().catch(()=>'');
    try{const d=JSON.parse(text);return String(d.error_summary||d.error_description||(typeof d.error==='string'?d.error:d.error?.['.tag'])||text).slice(0,300)}catch{return text.slice(0,300)}
  }
  async function token(fields,previous={}){
    const response=await send(TOKEN_URL,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({...fields,client_id:APP_KEY}).toString()});
    if(!response.ok){const s=response.status;throw new DropboxError(s===400||s===401?'auth':s===429||s>=500?'busy':'other',await readError(response))}
    const d=await response.json();
    const tokens={...previous,accessToken:d.access_token,expiresAt:now()+Math.max(60,Number(d.expires_in)||0)*1000,...(d.refresh_token?{refreshToken:d.refresh_token}:{})};
    if(!tokens.refreshToken)throw new DropboxError('auth','Dropbox did not return a lasting sign-in');
    saveTokens(tokens);return tokens;
  }
  async function accessToken(force){
    const t=loadTokens();
    if(!t?.refreshToken)throw new DropboxError('auth','Not signed in to Dropbox');
    if(!force&&t.accessToken&&t.expiresAt-now()>60000)return t.accessToken;
    return(await token({grant_type:'refresh_token',refresh_token:t.refreshToken},t)).accessToken;
  }
  async function call(url,arg,headers={},body){
    const go=async force=>send(url,{method:'POST',headers:{Authorization:'Bearer '+await accessToken(force),...(arg?{'Dropbox-API-Arg':JSON.stringify(arg)}:{}),...headers},body});
    let response=await go(false);if(response.ok)return response;
    let summary=await readError(response);
    // A token that ran out is renewed once. One without the needed permission would stay as limited.
    if(response.status===401&&!/missing_scope/.test(summary)){response=await go(true);if(response.ok)return response;summary=await readError(response)}
    const s=response.status;
    throw new DropboxError(/missing_scope/.test(summary)?'scope':s===401?'auth':s===409&&/not_found/.test(summary)?'not_found':s===409&&/conflict/.test(summary)?'conflict':s===409&&/insufficient_space/.test(summary)?'full':s===429||s>=500?'busy':'other',summary||'Dropbox answered '+s);
  }
  const ask=async(url,body)=>(await call(url,null,{'Content-Type':'application/json'},JSON.stringify(body))).json();
  return{
    finishSignIn:(code,verifier,redirectUri)=>token({code,grant_type:'authorization_code',redirect_uri:redirectUri,code_verifier:verifier}),
    // The text with the version it belongs to, or null if there is no file yet.
    async download(){
      try{const r=await call(DOWNLOAD_URL,{path:FILE_PATH}),rev=JSON.parse(r.headers.get('dropbox-api-result')||'{}').rev;
        if(!rev)throw new DropboxError('other','Dropbox did not say which version this is');
        return{text:await r.text(),rev}}
      catch(e){if(e.kind==='not_found')return null;throw e instanceof DropboxError?e:new DropboxError('offline',e?.message)}
    },
    // Writes only if the file is still at `rev`, or, without one, only if there is no file yet.
    upload:(text,rev)=>call(UPLOAD_URL,{path:FILE_PATH,mode:rev?{'.tag':'update',update:rev}:'add',autorename:false,mute:true,strict_conflict:true},{'Content-Type':'application/octet-stream'},text),
    // The small files next to the budget, as the iPhone automation writes them. Anything larger or .json is something else.
    async notes(){
      const out=[];let page=await ask(LIST_URL,{path:'',limit:200});
      for(;;){
        for(const f of page.entries)if(f['.tag']==='file'&&f.size<=2000&&!/\.json$/i.test(f.name))out.push(f);
        if(!page.has_more)break;
        page=await ask(LIST_URL+'/continue',{cursor:page.cursor})}
      return Promise.all(out.slice(0,50).map(async f=>({id:f.id,rev:f.rev,at:Math.min(Date.parse(f.client_modified)||Infinity,Date.parse(f.server_modified)),text:await(await call(DOWNLOAD_URL,{path:f.id})).text()})))},
    remove:f=>ask(DELETE_URL,{path:f.id,parent_rev:f.rev}),
    async signOut(){try{await send(REVOKE_URL,{method:'POST',headers:{Authorization:'Bearer '+await accessToken()}})}catch{}saveTokens(null)}
  };
}

// One complete sync. Another device may write in between; then it starts over with the new file.
export async function syncOnce(store,dropbox){
  for(let round=0;round<4;round++){
    const file=await dropbox.download();
    const merged=file?store.adopt(parseFile(file.text)):store.read();
    if(file&&serialize(merged)===serialize(parseFile(file.text)))return;
    try{await dropbox.upload(serialize(merged),file?.rev);return}catch(e){if(e.kind!=='conflict')throw e}
  }
  throw Object.assign(new Error('The file kept changing'),{kind:'busy'});
}

// Takes in the payments the iPhone automation left in the folder. Each becomes a tap whose id comes from its file, with
// the time of the payment as its last change: whatever was decided about it since, here or elsewhere, is later and wins.
// A file is only deleted once the budget in Dropbox has its payment.
export async function takePaid(store,dropbox){
  const mine=[],data=empty();
  for(const f of await dropbox.notes()){
    const note=readFile(f.text);if(!note)continue;
    mine.push(f);data.settings[TAP+PAY+f.id.replace(/^id:/,'')]={...note,at:f.at,t:f.at}}
  if(!mine.length)return 0;
  store.adopt(data);await syncOnce(store,dropbox);
  for(const f of mine)await dropbox.remove(f).catch(()=>{});
  return mine.length}

// ---- when to sync, and what the page shows about it
const TEXT={
  offline:'No connection to Dropbox. Syncing continues when you are back online.',
  busy:'Dropbox is not answering right now. Syncing will be tried again shortly.',
  auth:'The Dropbox sign-in is no longer valid. Please connect Dropbox again.',
  scope:'The Dropbox app is missing permissions. Turn on files.content.read and files.content.write under “Permissions” in the Dropbox App Console, then disconnect and connect again.',
  full:'Your Dropbox is full.',
  unsaved:'This browser has no room left to save your budget.',
  unreadable:'The file in Dropbox cannot be read. It has not been changed.',
  other:'Syncing did not work.'
};

// Opens the budget kept in this browser. `onState` gets {connected,syncing,error,message,syncedAt}
// on every change, `onNotice` a sentence for the person.
export function open({onState,onNotice}){
  const readJSON=key=>{try{return JSON.parse(localStorage.getItem(key))}catch{return null}};
  const writeJSON=(key,value)=>{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,JSON.stringify(value))};
  const tokens=()=>readJSON(TOKENS_KEY),connected=()=>Boolean(tokens()?.refreshToken);
  const redirectUri=location.origin+location.pathname.replace(/index\.html$/,'');
  let running=null,again=false,changed=false,error='',noNotes=false,lastTry=0,changeTimer,retryTimer;

  const show=()=>onState({connected:connected(),syncing:Boolean(running),error,noNotes,message:error?TEXT[error]||TEXT.other:'',syncedAt:tokens()?.syncedAt||0});
  const dropbox=createDropbox({loadTokens:tokens,saveTokens:next=>writeJSON(TOKENS_KEY,next)});
  const store=createStore({onChange(){changed=true;clearTimeout(changeTimer);changeTimer=setTimeout(sync,CHANGE_DELAY_MS)}});

  // Two tabs of one browser share the data, so one of them is enough.
  const locked=work=>navigator.locks?navigator.locks.request('cashwise-dropbox-sync',work):work();
  function sync(){
    clearTimeout(changeTimer);
    if(!connected())return Promise.resolve();
    if(running){again=true;return running}
    clearTimeout(retryTimer);lastTry=Date.now();changed=false;
    running=(async()=>{
      let problem='';
      try{await locked(async()=>{
        await syncOnce(store,dropbox);
        // Without the permission to look into the folder the budget itself still syncs
        try{await takePaid(store,dropbox);noNotes=false}catch(e){if(e?.kind!=='scope')throw e;noNotes=true}});writeJSON(TOKENS_KEY,{...tokens(),syncedAt:Date.now()})}
      catch(e){
        problem=e?.kind||'other';
        if(problem==='offline'||problem==='busy')retryTimer=setTimeout(sync,RETRY_MS);
        else if(problem!==error)onNotice(TEXT[problem]||TEXT.other);
      }
      error=problem;running=null;show();
      if(again){again=false;sync()}
    })();
    show();return running;
  }

  async function connect(){
    const verifier=randomToken(48),state=randomToken(16);
    const challenge=base64Url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
    writeJSON(SIGN_IN_KEY,{verifier,state,at:Date.now()});
    location.assign(AUTHORIZE_URL+'?'+new URLSearchParams({client_id:APP_KEY,response_type:'code',redirect_uri:redirectUri,token_access_type:'offline',code_challenge:challenge,code_challenge_method:'S256',state}));
  }
  async function disconnect(){
    clearTimeout(changeTimer);clearTimeout(retryTimer);
    again=false;while(running)await running;
    await dropbox.signOut();error='';show();
  }
  // Coming back from Dropbox: the address carries a code that works once.
  async function finishSignIn(){
    const q=new URLSearchParams(location.search),pending=readJSON(SIGN_IN_KEY);
    if(!pending||q.get('state')!==pending.state)return;
    writeJSON(SIGN_IN_KEY,null);history.replaceState(null,'',location.pathname);
    if(!q.get('code')||Date.now()-pending.at>SIGN_IN_MS){onNotice('The Dropbox sign-in was not completed.');return}
    try{await dropbox.finishSignIn(q.get('code'),pending.verifier,redirectUri);onNotice('Connected to Dropbox')}
    catch(e){onNotice(e?.kind==='offline'?TEXT.offline:'The Dropbox sign-in did not work. Please try again.')}
  }

  const soon=()=>{if(document.visibilityState==='visible'){if(Date.now()-lastTry>QUIET_MS)sync()}else if(changed)sync()};
  document.addEventListener('visibilitychange',soon);addEventListener('focus',soon);addEventListener('online',sync);
  addEventListener('storage',e=>{if(e.key===DATA_KEY||e.key===null)store.emit();if(e.key===TOKENS_KEY||e.key===null)show()});
  setInterval(()=>{if(document.visibilityState==='visible')sync()},RECHECK_MS);
  navigator.storage?.persist?.().catch(()=>{});
  show();finishSignIn().then(sync);
  return{store,connect,disconnect,sync};
}

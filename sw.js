// Lets Cashwise open at once and without internet: the stored copy is shown straight away, and the
// newest version is fetched in the background for the next time. The budget itself is not here.
const CACHE='cashwise-app-v1',WAIT_MS=3000;
const SHELL=self.registration.scope;
const FILES=['','lang.js','sync.js','plan.js','moves.js','carry.js','invest.js','cash.js','review.js','garden.js','wallet.js','bank.js','fonts/courier-prime.woff2','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/icon-maskable-512.png','icons/apple-touch-icon.png','icons/favicon-32.png','icons/favicon.svg'].map(f=>new URL(f,SHELL).href);
const get=async f=>{const r=await fetch(f,{cache:'no-cache'});if(!r.ok)throw new Error(r.status);return r};
const same=(a,b)=>{const x=new Uint8Array(a),y=new Uint8Array(b);return x.length===y.length&&x.every((v,i)=>v===y[i])};

// All files are replaced together or not at all, so the page never runs against parts of another version.
// A page that still shows the version before is told, also when it is not yet this worker's.
async function take(){
  const cache=await caches.open(CACHE),got=await Promise.all(FILES.map(get));
  const news=await Promise.all(got.map(r=>r.clone().arrayBuffer()));
  const olds=await Promise.all(FILES.map(async f=>(await cache.match(f))?.arrayBuffer()));
  if(FILES.every((f,i)=>olds[i]&&same(olds[i],news[i])))return;
  await Promise.all(FILES.map((f,i)=>cache.put(f,got[i])));
  if(olds.some(Boolean))for(const page of await self.clients.matchAll({type:'window',includeUncontrolled:true}))page.postMessage({type:'cashwise-updated'})}
// It starts a little later, when the page that is opening has loaded its parts from the stored copy.
let busy=null;
const refresh=()=>busy||=(async()=>{
  try{await new Promise(r=>setTimeout(r,WAIT_MS));await take()}catch{}finally{busy=null}})();

self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(take())});
self.addEventListener('message',e=>{if(e.data==='look')e.waitUntil(refresh())});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  // Compared without the query: Dropbox sends people back with ?code=… after signing in.
  const url=new URL(e.request.url),key=(url.origin+url.pathname).replace(/index\.html$/,'');
  if(e.request.method!=='GET'||!FILES.includes(key))return;
  if(e.request.mode==='navigate')e.waitUntil(refresh());
  e.respondWith(caches.open(CACHE).then(c=>c.match(key)).then(r=>r||get(key)))});

// Lets Cashwise open without internet. With a connection the newest version is always asked for
// first; the stored one is used when none arrives within PATIENCE_MS. The budget itself is not here.
const CACHE='cashwise-app-v1',PATIENCE_MS=4000;
const SHELL=self.registration.scope;
const FILES=['','sync.js','plan.js','moves.js','carry.js','cash.js','review.js','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/icon-maskable-512.png','icons/apple-touch-icon.png','icons/favicon-32.png','icons/favicon.svg'].map(f=>new URL(f,SHELL).href);

self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'no-cache'})))))});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  // Compared without the query: Dropbox sends people back with ?code=… after signing in.
  const url=new URL(e.request.url),key=(url.origin+url.pathname).replace(/index\.html$/,'');
  if(e.request.method!=='GET'||!FILES.includes(key))return;
  const fresh=fetch(key,{cache:'no-cache'}).then(async r=>{
    if(!r.ok)throw new Error(r.status);
    await(await caches.open(CACHE)).put(key,r.clone()).catch(()=>{});return r});
  e.waitUntil(fresh.catch(()=>{}));
  e.respondWith((async()=>{
    const stored=await(await caches.open(CACHE)).match(key);
    if(!stored)return fresh;
    return Promise.race([fresh.catch(()=>stored),new Promise(r=>setTimeout(r,PATIENCE_MS,stored))])})())});

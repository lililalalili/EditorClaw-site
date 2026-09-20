// This worker is deliberately scoped ONLY to /learning/english-audio/.
// It caches static app code, never uploaded ZIPs, media blobs, commands or logs.
const PREFIX='editorclaw-english-shell-';
const CACHE=PREFIX+'v1';
const FILES=['./','index.html','styles.css','app.mjs','player.mjs','catalog.mjs','intent.mjs','storage.mjs','zip.mjs','import-worker.mjs','vendor/fflate.mjs','icon.svg','icon-192.png','icon-512.png','manifest.webmanifest'];
const URLs=new Set(FILES.map(p=>new URL(p,self.registration.scope).href));
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll([...URLs]))));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
  if(event.request.method!=='GET'||!URLs.has(event.request.url))return;
  event.respondWith(caches.open(CACHE).then(async cache=>(await cache.match(event.request))||fetch(event.request)));
});

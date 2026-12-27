const prefix = 'video-rugby:' + self.registration.scope + ':';
const shell = prefix + '12-audit';
const files = ['../library/catalog-ui.js','../assets/js/match-selection.js?v=20261227-audit','./','./app.css?v=20261227-audit','./app.js?v=20261227-audit','./cup.js','./library-search.js?v=20261227-audit','./mark.svg','./icon-192.png','./icon-512.png','./manifest.webmanifest'];
const assets = new Set(files.map(path => new URL(path, self.registration.scope).href));
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(shell);
  await cache.addAll(files.map(path => new Request(path,{cache:'reload'})));
  await self.skipWaiting();
})()));
self.addEventListener('activate', event => event.waitUntil((async () => {
  for (const key of await caches.keys()) if (key.startsWith(prefix) && key !== shell) await caches.delete(key);
  await self.clients.claim();
})()));
self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET' || !assets.has(event.request.url)) return;
  event.respondWith(fetch(event.request,{cache:'no-cache'}).catch(() => caches.open(shell).then(cache => cache.match(event.request))));
});



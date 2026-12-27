'use strict';
// Increment this cache version whenever the admin shell or its JavaScript changes.
const CACHE_NAME='dpc-admin-shell-v2';
const CORE=['./','./index.html','./manifest.webmanifest','./admin.js'];
self.addEventListener('install',event=>event.waitUntil((async()=>{const cache=await caches.open(CACHE_NAME);await cache.addAll(CORE);await self.skipWaiting()})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{const keys=await caches.keys();await Promise.all(keys.filter(key=>key.startsWith('dpc-admin-shell-')&&key!==CACHE_NAME).map(key=>caches.delete(key)));await self.clients.claim()})()));
self.addEventListener('fetch',event=>{
 const request=event.request;
 if(request.method!=='GET')return;
 const url=new URL(request.url);
 if(url.origin!==self.location.origin)return;
 event.respondWith((async()=>{const cached=await caches.match(request);try{const fresh=await fetch(request);if(fresh.ok&&url.pathname.startsWith(new URL('./',self.registration.scope).pathname)){const cache=await caches.open(CACHE_NAME);cache.put(request,fresh.clone())}return fresh}catch(error){if(cached)return cached;if(request.mode==='navigate')return caches.match('./index.html');throw error}})());
});

const CACHE = 'dpc-v7.91-global-black-contrast';
const SHELL = [
  './', './index.html', './styles.css?v=20261219-v7.91-global-black-contrast', './app.js?v=20261219-v7.91-global-black-contrast',
  './supabase-config.js', './manifest.webmanifest?v=20261219-v7.91-global-black-contrast',
  './assets/logo-delivreparchrist.jpg', './assets/family-auth.jpg',
  './assets/cover-adoration.jpg', './assets/cover-louange.jpg', './assets/cover-fidele.jpg', './assets/cover-mafoi.jpg',
  './assets/dpc-notification-logo.svg?v=20261219-v7.91-global-black-contrast'
];
const CORE_PATHS = new Set(['/','/index.html','/app.js','/styles.css','/manifest.webmanifest','/supabase-config.js']);

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    await Promise.all(SHELL.map(async path=>{
      try{
        const response=await fetch(new Request(new URL(path,self.location.href),{cache:'reload'}));
        if(response.ok)await cache.put(path,response);
      }catch(error){console.warn('DPC precache indisponible :',path,error);}
    }));
  })());
});
self.addEventListener('message',event=>{
  if(event.data?.type==='DPC_SKIP_WAITING') self.skipWaiting();
});
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('dpc-')).map(k => caches.delete(k))))
      .then(() => caches.open(CACHE))
      .then(() => self.clients.claim())
      .then(() => self.clients.matchAll({type:'window',includeUncontrolled:true}))
      .then(clients => clients.forEach(client => client.postMessage({type:'DPC_FORCE_REFRESH'})))
  );
});
self.addEventListener('push',event=>{
 let data={title:'DELIVREPARCHRIST',body:'Une nouveauté vous attend.',url:'./#accueil'};
 try{if(event.data)data={...data,...event.data.json()};}catch(_){}
 const options={body:data.body||'Découvrez les nouveautés.',image:(typeof data.image==='string'&&/^https:\/\/(app\.delivreparchrist\.net|gpvwycmgcwhchjynkmyl\.supabase\.co)\//.test(data.image))?data.image:undefined,icon:'./assets/dpc-notification-logo.svg?v=20261218-favorite-cover-position1',tag:data.tag||'dpc-announcement',renotify:true,lang:'fr',dir:'auto',data:{url:data.url||'./#accueil'}};
 event.waitUntil(Promise.all([
  self.registration.showNotification(data.title||'DELIVREPARCHRIST',options),
  self.clients.matchAll({type:'window',includeUncontrolled:true}).then(clients=>{
   clients.forEach(client=>client.postMessage({type:'DPC_PLAY_NOTIFICATION_SOUND'}));
  })
 ]));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();const target=new URL(event.notification.data?.url||'./#accueil',self.location.origin).href;
 event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{for(const client of list){if('focus' in client){client.navigate(target);return client.focus();}}return self.clients.openWindow(target);}));
});
self.addEventListener('fetch',event=>{
 const req=event.request;
 if(req.method!=='GET'||new URL(req.url).origin!==self.location.origin)return;
 const url=new URL(req.url);
 if(req.mode==='navigate'){
  event.respondWith(fetch(req).then(res=>{
   if(res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put('./index.html',copy));}
   return res;
  }).catch(()=>caches.match('./index.html')));
  return;
 }
 // Les fichiers essentiels de l'application sont réseau-d'abord : le PWA ne
 // doit jamais préférer un ancien app.js/CSS/manifest à une version publiée.
 if(CORE_PATHS.has(url.pathname)){
  event.respondWith(fetch(new Request(req,{cache:'no-store'})).then(res=>{
   if(res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(req,copy));}
   return res;
  }).catch(()=>caches.match(req).then(cached=>cached||Response.error())));
  return;
 }
 event.respondWith(caches.match(req).then(cached=>cached||fetch(req).then(res=>{
  if(res.ok){const copy=res.clone();caches.open(CACHE).then(c=>c.put(req,copy));}
  return res;
 })));
});
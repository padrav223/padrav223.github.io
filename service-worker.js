const CACHE = 'dpc-v7.12-20261213';
const SHELL = [
  './', './index.html', './styles.css?v=20261213-12', './app.js?v=20261213-12', './supabase-config.js', './manifest.webmanifest',
  './assets/logo-delivreparchrist.jpg', './assets/hero-worship.jpg', './assets/family-auth.jpg',
  './assets/cover-adoration.jpg', './assets/cover-louange.jpg', './assets/cover-fidele.jpg', './assets/cover-mafoi.jpg',
  './assets/icon-192.png?v=20261213-13', './assets/icon-512.png?v=20261213-13', './assets/icon-maskable-512.png?v=20261213-13', './assets/apple-touch-icon.png?v=20261213-13'
];

self.addEventListener('install', event => {
  event.waitUntil((async()=>{
    const cache=await caches.open(CACHE);
    await Promise.all(SHELL.map(async path=>{
      const response=await fetch(new Request(new URL(path,self.location.href),{cache:'reload'}));
      if(response.ok)await cache.put(path,response);
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('message',event=>{
  if(event.data?.type==='SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('dpc-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('push',event=>{
 let data={title:'DELIVREPARCHRIST',body:'Une nouveauté vous attend.',url:'./#accueil'};
 try{if(event.data)data={...data,...event.data.json()};}catch(_){}
 const options={body:data.body||'Découvrez les nouveautés.',icon:'./assets/icon-192.png',badge:'./assets/icon-192.png',tag:data.tag||'dpc-announcement',renotify:true,data:{url:data.url||'./#accueil'}};
 if(typeof data.image==='string'&&data.image.startsWith('https://'))options.image=data.image;
 event.waitUntil(self.registration.showNotification(data.title||'DELIVREPARCHRIST',options));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();const target=new URL(event.notification.data?.url||'./#accueil',self.location.origin).href;
 event.waitUntil(self.clients.matchAll({type:'window',includeUncontrolled:true}).then(list=>{for(const client of list){if('focus' in client){client.navigate(target);return client.focus();}}return self.clients.openWindow(target);}));
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  // Pages : réseau d'abord, repli sur la version enregistrée hors ligne
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req).then(res => {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put('./index.html', copy));
        return res;
      }).catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Ressources : cache d'abord, puis réseau, avec mise en cache
  event.respondWith(
    caches.match(req).then(cached => cached || fetch(req).then(res => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(req, copy));
      }
      return res;
    }))
  );
});

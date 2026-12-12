const CACHE = 'dpc-v6.19-20261212';
const SHELL = [
  './', './index.html', './styles.css', './app.js', './supabase-config.js', './manifest.webmanifest',
  './assets/logo-delivreparchrist.jpg', './assets/hero-worship.jpg',
  './assets/cover-adoration.jpg', './assets/cover-louange.jpg', './assets/cover-fidele.jpg', './assets/cover-mafoi.jpg',
  './assets/icon-192.png', './assets/icon-512.png', './assets/icon-maskable-512.png', './assets/apple-touch-icon.png'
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

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('dpc-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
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

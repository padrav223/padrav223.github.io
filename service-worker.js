/* DELIVREPARCHRIST — PWA update & offline strategy */
/* Publication relancée le 13 décembre 2026 ; aucune logique fonctionnelle modifiée. */
const CACHE = 'dpc-v7.05-20261213';
const SHELL = [
  './', './index.html', './styles.css?v=20261213-56', './app.js?v=20261213-65',
  './supabase-config.js', './manifest.webmanifest',
  './assets/logo-delivreparchrist.jpg', './assets/logo-delivreparchrist.svg', './assets/hero-worship.jpg', './assets/family-auth.jpg',
  './assets/cover-adoration.jpg', './assets/cover-louange.jpg', './assets/cover-fidele.jpg', './assets/cover-mafoi.jpg',
  './assets/icon-192.png', './assets/icon-512.png', './assets/icon-maskable-512.png', './assets/apple-touch-icon.png'
];

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Cache chaque ressource indépendamment : une image absente ne bloque plus la mise à jour.
    await Promise.all(SHELL.map(async path => {
      try {
        const response = await fetch(new Request(new URL(path, self.location.href), { cache: 'reload' }));
        if (response.ok) await cache.put(path, response);
      } catch (error) {
        console.warn('DPC PWA : ressource non mise en cache', path, error);
      }
    }));
    await self.skipWaiting();
  })());
});

// Permet aussi au client de demander explicitement l'activation d'une version prête.
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith('dpc-') && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('push', event => {
  let data = { title: 'DELIVREPARCHRIST', body: 'Une nouveauté vous attend.', url: './#accueil' };
  try { if (event.data) data = { ...data, ...event.data.json() }; } catch (_) {}
  const options = {
    body: data.body || 'Découvrez les nouveautés.',
    icon: './assets/icon-192.png',
    badge: './assets/icon-192.png',
    tag: data.tag || 'dpc-announcement',
    renotify: true,
    data: { url: data.url || './#accueil' }
  };
  if (typeof data.image === 'string' && data.image.startsWith('https://')) options.image = data.image;
  event.waitUntil(self.registration.showNotification(data.title || 'DELIVREPARCHRIST', options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || './#accueil', self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    for (const client of list) {
      if ('focus' in client) {
        client.navigate(target);
        return client.focus();
      }
    }
    return self.clients.openWindow(target);
  }));
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;

  // Navigation : toujours privilégier le serveur, conserver une copie pour le mode hors ligne.
  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(new Request(request, { cache: 'no-cache' }));
        if (response.ok) {
          const copy = response.clone();
          await (await caches.open(CACHE)).put('./index.html', copy);
        }
        return response;
      } catch (_) {
        return (await caches.match('./index.html')) || Response.error();
      }
    })());
    return;
  }

  const pathname = new URL(request.url).pathname;
  const isCodeAsset = request.destination === 'script' ||
    request.destination === 'style' || /\.(?:js|css)$/i.test(pathname);

  if (isCodeAsset) {
    // JS/CSS : réseau d'abord pour éviter de servir indéfiniment une ancienne interface.
    // En cas de perte de réseau, repli sur la dernière copie disponible.
    event.respondWith((async () => {
      try {
        const response = await fetch(new Request(request, { cache: 'no-cache' }));
        if (response.ok) {
          const copy = response.clone();
          await (await caches.open(CACHE)).put(request, copy);
        }
        return response;
      } catch (_) {
        return (await caches.match(request)) ||
          (await caches.match(request, { ignoreSearch: true })) || Response.error();
      }
    })());
    return;
  }

  // Images et ressources statiques : cache d'abord pour préserver la rapidité et le hors-ligne.
  event.respondWith((async () => {
    const cached = await caches.match(request);
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) {
        const copy = response.clone();
        await (await caches.open(CACHE)).put(request, copy);
      }
      return response;
    } catch (_) {
      return Response.error();
    }
  })());
});

/* Ce soir ? · service worker
   - garde l'app en cache pour qu'elle s'ouvre même sans réseau ;
   - gère les clics sur les notifications (« Je viens » sans ouvrir l'app). */
const VERSION = 'cesoir-v2.0.0';
const CORE = [
  './',
  'index.html',
  'css/app.css',
  'js/app.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/badge-96.png',
  'icons/favicon.svg',
];
const RUNTIME_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Fichiers de l'app : réseau d'abord (toujours la dernière version), cache si hors ligne.
  if (url.origin === self.location.origin) {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res.ok) {
          const cache = await caches.open(VERSION);
          cache.put(req, res.clone());
        }
        return res;
      } catch (e) {
        const hit = await caches.match(req, { ignoreSearch: true });
        return hit || (req.mode === 'navigate' ? caches.match('./') : Response.error());
      }
    })());
    return;
  }

  // Polices et bibliothèque du QR code : cache d'abord.
  if (RUNTIME_HOSTS.includes(url.hostname)) {
    event.respondWith((async () => {
      const hit = await caches.match(req);
      if (hit) return hit;
      try {
        const res = await fetch(req);
        if (res.ok || res.type === 'opaque') {
          const cache = await caches.open(VERSION);
          cache.put(req, res.clone());
        }
        return res;
      } catch (e) {
        return Response.error();
      }
    })());
  }
});

self.addEventListener('notificationclick', (event) => {
  const n = event.notification;
  const data = n.data || {};
  const action = event.action;
  n.close();
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const client = all[0];
    const base = self.registration.scope;

    // Bouton « Je viens » / « Peut-être » : on répond sans ouvrir l'app si elle tourne déjà.
    if (action && data.planId) {
      if (client) {
        client.postMessage({ type: 'notif-click', planId: data.planId, action });
        await self.registration.showNotification(action === 'oui' ? 'C’est noté, tu viens 🙌' : 'C’est noté, tu hésites 🤔', {
          body: 'L’orga est au courant.',
          icon: 'icons/icon-192.png',
          badge: 'icons/badge-96.png',
          tag: 'ack',
          silent: true,
        });
        await new Promise((r) => setTimeout(r, 4000));
        (await self.registration.getNotifications({ tag: 'ack' })).forEach((x) => x.close());
        return;
      }
      await self.clients.openWindow(`${base}?plan=${encodeURIComponent(data.planId)}&rsvp=${encodeURIComponent(action)}`);
      return;
    }

    // Tap sur la notification : on ouvre le plan.
    if (client) {
      if (data.planId) client.postMessage({ type: 'notif-click', planId: data.planId, open: true });
      await client.focus();
      return;
    }
    await self.clients.openWindow(data.planId ? `${base}?plan=${encodeURIComponent(data.planId)}` : base);
  })());
});

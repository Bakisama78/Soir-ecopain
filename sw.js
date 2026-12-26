/* Ce soir ? · service worker
   - garde l'app en cache pour qu'elle s'ouvre même sans réseau ;
   - reçoit les notifications push envoyées par le serveur et les affiche ;
   - « Je viens » / « Peut-être » depuis la notif : la réponse part sans ouvrir l'app. */
importScripts('js/config.js');
const CFG = self.CESOIR_CONFIG;
const VERSION = 'cesoir-v3.0.0';
const CORE = [
  './',
  'index.html',
  'css/app.css',
  'js/config.js',
  'js/vendor/supabase.js',
  'js/app.js',
  'manifest.webmanifest',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/badge-96.png',
  'icons/favicon.svg',
];
const RUNTIME_HOSTS = ['fonts.googleapis.com', 'fonts.gstatic.com', 'cdnjs.cloudflare.com'];
const SCOPE = self.registration.scope;
const DEMO = SCOPE + 'demo/';
const ICON = SCOPE + 'icons/icon-192.png';
const BADGE = SCOPE + 'icons/badge-96.png';
const LABELS = { oui: '🙌 Je viens', peut_etre: '🤔 Peut-être' };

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
        if (hit) return hit;
        if (req.mode === 'navigate') return (await caches.match(url.href.startsWith(DEMO) ? DEMO : './')) || Response.error();
        return Response.error();
      }
    })());
    return;
  }

  // Polices et bibliothèque du QR code : cache d'abord.
  // (Le serveur Supabase n'est jamais mis en cache : ses données sont toujours fraîches.)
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

/* ---------- Outils ---------- */
async function windows() {
  return self.clients.matchAll({ type: 'window', includeUncontrolled: true });
}
const isDemo = (c) => c.url.startsWith(DEMO);
async function appWindows() {
  return (await windows()).filter((c) => c.url.startsWith(SCOPE) && !isDemo(c));
}
// Chrome, Edge, Samsung… (hors iPhone) tolèrent un push sans notif quand l'app est à l'écran.
// Safari et Firefox, non : chez eux on affiche toujours la notif.
const lenient = /Chrome\//.test(self.navigator.userAgent) && !/iPhone|iPad|iPod/.test(self.navigator.userAgent);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function ack(title, body) {
  await self.registration.showNotification(title, { body, icon: ICON, badge: BADGE, tag: 'ack', silent: true });
  await sleep(4000);
  (await self.registration.getNotifications({ tag: 'ack' })).forEach((x) => x.close());
}

/* ---------- Notifications push ---------- */
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; }
  catch (e) { d = { t: 'Ce soir ?', b: event.data ? event.data.text() : '' }; }
  event.waitUntil(handlePush(d));
});

async function handlePush(d) {
  const title = d.t || 'Ce soir ?';
  const wins = await appWindows();
  const visible = wins.some((c) => c.focused && c.visibilityState === 'visible');
  // L'app est ouverte devant toi : elle affiche sa propre bannière (sauf pour le test).
  const shown = !(visible && lenient && d.kind !== 'test');
  for (const c of wins) c.postMessage({ type: 'push', data: d, shown });
  if (!shown) return false;

  const opts = {
    body: d.b || '',
    icon: ICON,
    badge: BADGE,
    tag: d.tag || undefined,
    renotify: !!d.tag && d.kind !== 'comment',
    data: { planId: d.plan || null, rsvp: d.rsvp || null, u: d.u || null, kind: d.kind || null },
    vibrate: [60, 40, 60],
    timestamp: Date.now(),
  };
  if (d.rsvp && d.plan) opts.actions = [{ action: 'oui', title: LABELS.oui }, { action: 'peut_etre', title: LABELS.peut_etre }];
  // Plan annulé : son invitation (même étiquette) est remplacée ; on retire aussi la discussion.
  if (d.kind === 'cancel' && d.plan) (await self.registration.getNotifications({ tag: 'chat-' + d.plan })).forEach((x) => x.close());
  await self.registration.showNotification(title, opts);
  return true;
}

/* Réponse depuis la notification, sans ouvrir l'app */
async function rsvpFromNotif(data, status) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 4000); // au-delà, on ouvre l'app à la place
  try {
    const res = await fetch(CFG.functionsUrl + '/rsvp', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan: data.planId, user: data.u, status, token: data.rsvp }),
      signal: ctrl.signal,
    });
    let body = {};
    try { body = await res.json(); } catch (e) { /* réponse vide */ }
    return { status: res.status, ...body };
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('notificationclick', (event) => {
  const n = event.notification;
  n.close();
  event.waitUntil(handleClick(n.data || {}, event.action));
});

async function handleClick(data, action) {
  // Notifications de la démo : tout se passe dans la démo.
  if (data.demo) {
    const client = (await windows()).find(isDemo);
    if (client) {
      if (action && data.planId) client.postMessage({ type: 'notif-click', planId: data.planId, action });
      else if (data.planId) client.postMessage({ type: 'notif-click', planId: data.planId, open: true });
      if (!action) await client.focus().catch(() => {});
      return;
    }
    await self.clients.openWindow(DEMO + (data.planId ? `?plan=${encodeURIComponent(data.planId)}` : ''));
    return;
  }

  const planQ = data.planId ? `?plan=${encodeURIComponent(data.planId)}` : '';

  // « Je viens » / « Peut-être »
  if (LABELS[action] && data.planId) {
    if (data.rsvp && data.u) {
      try {
        const r = await rsvpFromNotif(data, action);
        if (r.ok) {
          for (const c of await appWindows()) c.postMessage({ type: 'refresh' });
          const orga = r.orga ? `${r.orga} est au courant.` : 'L’orga est au courant.';
          if (r.state === 'attente') await ack(`⏳ Complet : tu es n°${r.rank} sur la liste d’attente`, 'Si une place se libère, on te prévient.');
          else await ack(action === 'oui' ? 'C’est noté, tu viens 🙌' : 'C’est noté, tu hésites 🤔', orga);
          return;
        }
        if (r.error === 'annule') { await ack('❌ Ce plan a été annulé', 'Pas de soirée cette fois.'); return; }
      } catch (e) { /* réseau lent ou absent : on ouvre l'app */ }
    }
    await self.clients.openWindow(`${SCOPE}${planQ}${planQ ? '&' : '?'}rsvp=${encodeURIComponent(action)}`);
    return;
  }

  // Tap sur la notification : on ouvre l'app (sur le plan concerné).
  const client = (await appWindows())[0];
  if (client) {
    try {
      await client.focus();
      if (data.planId) client.postMessage({ type: 'notif-click', planId: data.planId });
      return;
    } catch (e) { /* fenêtre impossible à mettre devant : on en ouvre une */ }
  }
  await self.clients.openWindow(SCOPE + planQ);
}

// Le navigateur a renouvelé l'abonnement : on se réabonne avec la même clé.
// L'app enregistre le nouvel abonnement sur le serveur à sa prochaine ouverture.
self.addEventListener('pushsubscriptionchange', (event) => {
  const key = event.oldSubscription && event.oldSubscription.options && event.oldSubscription.options.applicationServerKey;
  if (!key) return;
  event.waitUntil(self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }).catch(() => {}));
});

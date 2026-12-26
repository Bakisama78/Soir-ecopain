'use strict';
/* =====================================================================
   Ce soir ? · démo v2 (copie figée de la démo, servie sur /demo/)
   Les potes sont simulés et tout reste sur l'appareil (localStorage) :
   aucune donnée n'est envoyée nulle part.
   ===================================================================== */

/* ---------- Contenu de la démo ---------- */
const FRIENDS = [
  { n: 'Léa', c: '#ff8a5c', e: '🦊' },
  { n: 'Karim', c: '#7cc4ff', e: '🐻' },
  { n: 'Thomas', c: '#b892ff', e: '🐙' },
  { n: 'Inès', c: '#4fd1a1', e: '🐸' },
  { n: 'Julie', c: '#ffd166', e: '🦄' },
  { n: 'Max', c: '#ff9fc2', e: '🐼' },
];
const EMOJIS = ['😎', '🦊', '🐻', '🐸', '🐙', '🦄', '🐼', '🦖'];
const STATUS = {
  oui: { e: '🙌', l: 'Je viens' },
  peut_etre: { e: '🤔', l: 'Peut-être' },
  non: { e: '😴', l: 'Pas dispo' },
};
const TYPES = {
  posee: { e: '🛋️', l: 'Soirée posée', s: 'Chez quelqu’un' },
  sortie: { e: '🍻', l: 'Sortie', s: 'Bar, resto, ciné…' },
};
const IDEAS = {
  posee: ['Raclette chez moi', 'Apéro chez moi', 'Soirée film', 'Jeux de société'],
  sortie: ['Verre en terrasse', 'Resto ce soir ?', 'Ciné', 'Concert'],
};
const ITEM_IDEAS = ['🍷 Vin', '🍺 Bières', '🥤 Softs', '🍿 Chips', '🥖 Pain', '🧀 Fromage', '🍰 Dessert', '🧊 Glaçons'];
const FRIEND_PLANS = [
  { by: 'Thomas', type: 'sortie', at: '21:00', title: 'Ciné ce soir, qui vient ?', loc: 'Cinéma des Halles', note: 'Je prends les places si vous êtes chauds', items: [] },
  { by: 'Léa', type: 'posee', at: '20:30', title: 'Pizza + match chez moi', loc: 'Chez Léa', note: 'Je fais les pizzas, ramenez à boire 🍕', items: ['🍺 Bières', '🥤 Softs', '🍰 Dessert'] },
  { by: 'Julie', type: 'sortie', at: '22:00', title: 'Karaoké ce soir 🎤', loc: 'Le Bar à Chanter', note: 'Personne ne juge, promis', items: [] },
  { by: 'Max', type: 'posee', at: '21:00', title: 'Soirée Mario Kart', loc: 'Chez Max', note: '4 manettes, on fera tourner', items: ['🍿 Chips', '🍺 Bières'] },
];
const DISPO_PLANS = [
  { by: 'Karim', type: 'sortie', at: '21:30', title: 'Un verre tranquille ?', loc: 'Le Comptoir du canal', note: 'Vu que t’es dispo, on se fait un verre ?', items: [] },
  { by: 'Léa', type: 'posee', at: '20:30', title: 'Viens dîner, j’ai fait trop de pâtes', loc: 'Chez Léa', note: 'Sérieux, il y en a pour 6 🍝', items: ['🍷 Vin', '🍰 Dessert'] },
];
const GROUP = { name: 'La Bande', code: 'XK7P2Q' };
const KEY = 'cesoir-demo-v2';

/* ---------- Temps ---------- */
const MIN = 60e3, HOUR = 36e5, DAY = 864e5;
const now = () => Date.now();
const pad = (n) => String(n).padStart(2, '0');
function dayStart(offset = 0, from = now()) { const d = new Date(from); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + offset); return d.getTime(); }
function withTime(day, hm) { const [h, m] = hm.split(':').map(Number); const d = new Date(day); d.setHours(h || 0, m || 0, 0, 0); return d.getTime(); }
function hhmm(ms) { const d = new Date(ms); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }
function isoDay(ms) { const d = new Date(ms); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
function fromIsoDay(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d).getTime(); }
const roundUp15 = (ms) => Math.ceil(ms / (15 * MIN)) * 15 * MIN;
// L'heure voulue ce soir, ou un peu plus d'une heure après maintenant s'il est déjà tard.
function tonightAt(hm, extraMin = 0) { const t = withTime(dayStart(0), hm); return t > now() + 30 * MIN ? t : roundUp15(now() + (75 + extraMin) * MIN); }
// Le statut « dispo » tient jusqu'à 5 h du matin.
function endOfNight() { const d = new Date(); if (d.getHours() >= 5) d.setDate(d.getDate() + 1); d.setHours(5, 0, 0, 0); return d.getTime(); }
function shortcut(key) {
  if (key === 'soir') { const t = tonightAt('20:00'); return { day: dayStart(0, t), time: hhmm(t) }; }
  if (key === 'demain') return { day: dayStart(1), time: '20:00' };
  if (key === 'weekend') {
    const wd = new Date().getDay(); // 0 = dimanche, 6 = samedi
    if (wd === 6 || wd === 0) return shortcut('soir');
    return { day: dayStart(6 - wd), time: '20:00' };
  }
  return null;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function dayLabel(ms) {
  const diff = Math.round((dayStart(0, ms) - dayStart(0)) / DAY);
  const d = new Date(ms);
  if (diff === 0) return d.getHours() >= 17 ? 'Ce soir' : 'Aujourd’hui';
  if (diff === 1) return 'Demain';
  if (diff === -1) return 'Hier';
  return cap(d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' }));
}
function fmtHour(ms) { const d = new Date(ms); return d.getHours() + 'h' + (d.getMinutes() ? pad(d.getMinutes()) : ''); }
const fmtWhen = (ms) => dayLabel(ms) + ' · ' + fmtHour(ms);
function relative(ms) {
  const diff = ms - now();
  if (diff <= 0) return diff > -4 * HOUR ? 'en cours' : '';
  if (diff < HOUR) return 'dans ' + Math.max(1, Math.round(diff / MIN)) + ' min';
  if (diff < 12 * HOUR) return 'dans ' + Math.round(diff / HOUR) + ' h';
  return '';
}
function ago(ms) {
  const m = Math.round((now() - ms) / MIN);
  if (m < 1) return 'à l’instant';
  if (m < 60) return 'il y a ' + m + ' min';
  if (m < 48 * 60) return 'il y a ' + Math.round(m / 60) + ' h';
  return 'il y a ' + Math.round(m / 1440) + ' j';
}

/* ---------- État ---------- */
let seq = 0;
const newId = (prefix) => prefix + now().toString(36) + (seq++).toString(36);
const said = (s, minsAgo) => ({ s, t: now() - minsAgo * MIN });

function demoPlans() {
  const wk = shortcut('weekend');
  const petanque = tonightAt('19:00');
  let raclette = withTime(wk.day, wk.time);
  if (Math.abs(raclette - petanque) < 30 * MIN) raclette = petanque + 30 * MIN; // tard le soir : on décale
  return [
    {
      id: newId('p'), type: 'sortie', title: 'Pétanque + apéro au canal', when: petanque,
      location: 'Canal Saint-Martin, Paris', max: null, note: 'Ramenez des boules si vous en avez 🎯', by: 'Karim',
      responses: { Karim: said('oui', 95), 'Léa': said('oui', 70), Julie: said('peut_etre', 40) },
      items: [{ id: 'a', label: '🍺 Bières', by: 'Léa' }, { id: 'b', label: '🍿 Chips', by: null }, { id: 'c', label: '🎯 Boules de pétanque', by: null }],
      comments: [{ by: 'Léa', body: 'Je ramène des bières bien fraîches 🍺', t: now() - 50 * MIN }],
      createdAt: now() - 95 * MIN,
    },
    {
      id: newId('p'), type: 'posee', title: 'Raclette chez Julie', when: raclette,
      location: '8 rue Oberkampf, 4e étage', max: 4, note: 'Le fromage est commandé. Quatre places autour de l’appareil, pas une de plus 🧀', by: 'Julie',
      responses: { Julie: said('oui', 300), 'Inès': said('oui', 280), Thomas: said('oui', 200), Max: said('oui', 120), Karim: said('non', 100) },
      items: [{ id: 'a', label: '🍷 Vin', by: 'Inès' }, { id: 'b', label: '🥖 Pain', by: 'Max' }, { id: 'c', label: '🍰 Dessert', by: null }],
      comments: [], demoWaitlist: true, createdAt: now() - 300 * MIN,
    },
    {
      id: newId('p'), type: 'posee', title: 'Soirée jeux de société', when: withTime(dayStart(1), '20:30'),
      location: '12 rue des Lilas, chez Inès', max: 8, note: 'Chacun ramène un jeu ou de quoi grignoter', by: 'Inès',
      responses: { 'Inès': said('oui', 400), Thomas: said('oui', 210), Max: said('non', 100) },
      items: [{ id: 'a', label: '🎲 Un jeu', by: 'Thomas' }, { id: 'b', label: '🍿 Chips', by: null }, { id: 'c', label: '🥤 Softs', by: null }],
      comments: [], createdAt: now() - 400 * MIN,
    },
  ].map((p) => ({ seen: false, reminded: false, ...p }));
}
function friendsDispo() { return { 'Léa': endOfNight(), Karim: endOfNight() }; }
function freshState() {
  return {
    v: 2,
    me: null,
    settings: { posee: true, sortie: true, rappels: true, dnd: false },
    dispo: { me: 0, friends: friendsDispo() },
    plans: demoPlans(),
    friendIdx: 0,
    dispoIdx: 0,
    lastFriendPlan: 0,
    tipDone: false,
  };
}
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.v === 2 && Array.isArray(s.plans)) return s; } catch (e) { /* stockage indisponible */ }
  return freshState();
}
let S = load();
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* mode privé : tant pis */ } }

/* ---------- Outils ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const me = () => (S.me ? S.me.prenom : null);
const isMe = (n) => !!S.me && n === S.me.prenom;
const plural = (n, one, many) => n + ' ' + (n > 1 ? many : one);
const shuffle = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1]);
const appUrl = () => location.origin + location.pathname;
const plan = (id) => S.plans.find((p) => p.id === id);
const upcoming = () => S.plans.filter((p) => p.when > now() - 4 * HOUR).sort((a, b) => a.when - b.when);

function person(name) {
  if (isMe(name)) return { n: name, c: '#f4effb', e: S.me.emoji, photo: S.me.photo };
  return FRIENDS.find((f) => f.n === name) || { n: name, c: '#a59bbb', e: '🙂' };
}
function av(name, size = '') {
  const p = person(name);
  const inner = p.photo ? `<img src="${esc(p.photo)}" alt="">` : p.e;
  return `<span class="av ${size}" style="--avc:${p.c}" title="${esc(p.n)}">${inner}</span>`;
}
const who = (n) => (isMe(n) ? 'Toi' : esc(n));

// Qui vient, qui attend : les « oui » sont classés par heure de réponse.
function roster(p) {
  const entries = Object.entries(p.responses);
  const going = entries.filter(([, r]) => r.s === 'oui').sort((a, b) => a[1].t - b[1].t).map(([n]) => n);
  const confirmed = p.max ? going.slice(0, p.max) : going;
  return {
    confirmed,
    waitlist: p.max ? going.slice(p.max) : [],
    maybe: entries.filter(([, r]) => r.s === 'peut_etre').map(([n]) => n),
    no: entries.filter(([, r]) => r.s === 'non').map(([n]) => n),
    full: !!p.max && confirmed.length >= p.max,
  };
}
function myState(p) {
  const r = S.me && p.responses[me()];
  if (!r) return null;
  if (r.s === 'oui') { const i = roster(p).waitlist.indexOf(me()); if (i >= 0) return { s: 'attente', rank: i + 1 }; }
  return { s: r.s };
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 2600);
}
function vibrate(pattern) {
  try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(pattern); } catch (e) { /* pas de vibreur */ }
}
async function copyText(text, okMsg) {
  try { await navigator.clipboard.writeText(text); toast(okMsg); }
  catch (e) { toast('Copie impossible ici : sélectionne le texte à la main'); }
}

/* ---------- App installable ---------- */
const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let installPrompt = null;
function installState() {
  if (isStandalone()) return 'installed';
  if (installPrompt) return 'prompt';
  if (isIOS) return 'ios';
  return 'none';
}
async function doInstall() {
  if (!installPrompt) return;
  installPrompt.prompt();
  try { await installPrompt.userChoice; } catch (e) { /* ignoré */ }
  installPrompt = null;
  render();
}
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installPrompt = e; render(); });
window.addEventListener('appinstalled', () => { installPrompt = null; toast('📲 App installée sur ton écran d’accueil'); render(); });

/* ---------- Notifications ---------- */
function notifStatus() {
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return isIOS && !isStandalone() ? 'ios-install' : 'unsupported';
  return Notification.permission; // default | granted | denied
}
async function enableNotifs() {
  if (notifStatus() !== 'default') return;
  let res = 'default';
  try { res = await Notification.requestPermission(); } catch (e) { /* refus silencieux */ }
  if (res === 'granted') {
    toast('🔔 Notifs activées');
    showSystem({ title: '🔔 C’est bon, les notifs marchent !', body: 'Quitte l’app : la prochaine invitation arrivera ici, même écran verrouillé.' }).catch(() => {});
  } else if (res === 'denied') {
    toast('Notifs refusées : tu pourras les réactiver dans les réglages du navigateur');
  }
  render();
}
async function showSystem({ title, body, planId, rsvp }) {
  const opts = { body, icon: '../icons/icon-192.png', badge: '../icons/badge-96.png', data: { planId: planId || null, demo: true }, vibrate: [60, 40, 60] };
  if (planId) { opts.tag = 'plan-' + planId; opts.renotify = true; }
  if (rsvp && planId) opts.actions = [{ action: 'oui', title: '🙌 Je viens' }, { action: 'peut_etre', title: '🤔 Peut-être' }];
  const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
  if (reg) return reg.showNotification(title, opts);
  return new Notification(title, { body, icon: opts.icon, tag: opts.tag }); // ordinateur sans service worker
}

let bannerTimer;
let pendingBanner = null;
function showBanner({ title, body, planId, rsvp }) {
  const n = $('#notif');
  n.innerHTML = `
    <div class="nhead" ${planId ? `data-act="nopen" data-id="${planId}"` : ''}>
      <img class="appicon" src="../icons/icon-192.png" alt="">
      <div class="ntext">
        <div class="ntop"><span>CE SOIR ?</span><span>maintenant</span></div>
        <div class="ntitle">${esc(title)}</div>
        <div class="nbody">${esc(body)}</div>
      </div>
    </div>
    ${rsvp && planId ? `<div class="nactions">${Object.entries(STATUS).map(([k, s]) => `<button data-act="nrsvp" data-s="${k}" data-id="${planId}">${s.e} ${s.l}</button>`).join('')}</div>` : ''}`;
  n.classList.add('show');
  vibrate([40, 30, 40]);
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(hideBanner, rsvp ? 9000 : 5500);
}
function hideBanner() { $('#notif').classList.remove('show'); }

// Une notif : bannière si l'app est ouverte, vraie notif système si elle est en arrière-plan.
function notify(n) {
  if (S.settings.dnd) { toast('🔕 Notif reçue en silence (ne pas déranger)'); return; }
  if (n.type && !S.settings[n.type]) { toast(`🔕 Notif masquée : tu as coupé les ${n.type === 'posee' ? 'soirées posées' : 'sorties'}`); return; }
  if (n.kind === 'reminder' && !S.settings.rappels) return;
  if (document.visibilityState === 'hidden') {
    if (notifStatus() === 'granted') { showSystem(n).catch(() => { pendingBanner = n; }); return; }
    pendingBanner = n;
    return;
  }
  showBanner(n);
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (pendingBanner) { showBanner(pendingBanner); pendingBanner = null; }
    tick();
  }
});

/* ---------- Potes simulés ---------- */
const timers = new Set();
function later(ms, fn) { const t = setTimeout(() => { timers.delete(t); fn(); }, ms); timers.add(t); }
function clearTimers() { timers.forEach(clearTimeout); timers.clear(); }

function setResponse(id, name, s) {
  const p = plan(id);
  if (!p) return false;
  const prev = p.responses[name];
  if (prev && prev.s === s) return false; // même réponse : on garde sa place dans la file
  const wasIn = roster(p).confirmed.includes(me());
  p.responses[name] = { s, t: now() };
  const isIn = roster(p).confirmed.includes(me());
  save();
  if (!wasIn && isIn && !isMe(name) && p.responses[me()]?.s === 'oui') {
    later(600, () => notify({ kind: 'spot', planId: id, title: '🎉 Une place s’est libérée, tu en es !', body: `${p.title} · ${fmtWhen(p.when)}` }));
  }
  return true;
}

function addFriendPlan(fp) {
  const p = {
    id: newId('f'), type: fp.type, title: fp.title, when: tonightAt(fp.at || '21:00', 15 * (S.plans.length % 4)), location: fp.loc, max: null, note: fp.note,
    by: fp.by, responses: { [fp.by]: { s: 'oui', t: now() } },
    items: (fp.items || []).map((label, i) => ({ id: 'i' + i, label, by: null })),
    comments: [], seen: false, reminded: false, createdAt: now(),
  };
  S.plans.push(p);
  S.lastFriendPlan = now();
  save();
  render();
  return p;
}
function friendProposes() {
  if (!S.me) return;
  const fp = FRIEND_PLANS[S.friendIdx % FRIEND_PLANS.length];
  S.friendIdx++;
  const p = addFriendPlan(fp);
  notify({ kind: 'invite', type: p.type, rsvp: true, planId: p.id, title: `${person(fp.by).e} ${fp.by} propose : ${fp.title}`, body: `${TYPES[p.type].e} ${fmtWhen(p.when)} · ${fp.loc}` });
  simulateCrowd(p.id, false);
}

// Les potes répondent petit à petit. Sur ton plan, chaque réponse te notifie.
function simulateCrowd(id, aboutMyPlan) {
  const p = plan(id);
  if (!p) return;
  const pool = shuffle(FRIENDS.map((f) => f.n).filter((n) => n !== p.by && !p.responses[n])).slice(0, aboutMyPlan ? 4 : 3);
  const picks = ['oui', 'oui', 'oui', 'peut_etre', 'non'];
  pool.forEach((name, i) => later(3500 + i * 6000 + Math.random() * 2000, () => {
    const cur = plan(id);
    if (!cur) return;
    const s = picks[Math.floor(Math.random() * picks.length)];
    setResponse(id, name, s);
    let claimed = null;
    if (s === 'oui' && Math.random() < 0.65) {
      claimed = cur.items.find((it) => !it.by) || null;
      if (claimed) claimed.by = name;
    }
    save();
    render();
    if (!aboutMyPlan) return;
    const ro = roster(cur);
    const state = ro.waitlist.includes(name) ? 'attente' : s;
    const verb = { oui: `vient à « ${cur.title} » 🎉`, attente: `est sur liste d’attente pour « ${cur.title} »`, peut_etre: `hésite pour « ${cur.title} » 🤔`, non: `ne peut pas venir à « ${cur.title} »` }[state];
    const body = (claimed ? `${name} ramène ${claimed.label} · ` : '') + plural(ro.confirmed.length, 'vient', 'viennent') + ' pour l’instant';
    notify({ kind: 'reply', planId: id, title: `${person(name).e} ${name} ${verb}`, body });
  }));
  if (aboutMyPlan) {
    later(13500, () => {
      const cur = plan(id);
      if (!cur) return;
      const by = pool[0] || 'Léa';
      const body = cur.type === 'posee' ? 'Je peux venir un peu en avance pour aider 🙂' : 'Je réserve une table ?';
      cur.comments.push({ by, body, t: now() });
      save();
      render();
      notify({ kind: 'comment', planId: id, title: `💬 ${by} a commenté « ${cur.title} »`, body });
    });
  }
}

// Démo de la liste d'attente : une place se libère peu après.
function scheduleDemoCancellation(id) {
  const p = plan(id);
  if (!p || p.demoWaitlistDone) return;
  p.demoWaitlistDone = true;
  save();
  later(15000, () => {
    const cur = plan(id);
    if (!cur) return;
    const leaver = roster(cur).confirmed.find((n) => n !== cur.by && !isMe(n));
    if (!leaver) return;
    cur.comments.push({ by: leaver, body: 'Désolé, je ne peux plus venir 😢 Je laisse ma place !', t: now() });
    setResponse(id, leaver, 'non');
    render();
  });
}

let dispoTriggered = false;
function toggleDispo() {
  if (S.dispo.me > now()) {
    S.dispo.me = 0;
    save();
    render();
    toast('Tu n’apparais plus comme dispo');
    return;
  }
  S.dispo.me = endOfNight();
  save();
  render();
  toast('🙋 Tes potes voient que tu es dispo ce soir');
  if (dispoTriggered) return;
  dispoTriggered = true;
  later(7000, () => {
    if (!(S.dispo.me > now())) return;
    const fp = DISPO_PLANS[S.dispoIdx % DISPO_PLANS.length];
    S.dispoIdx++;
    const p = addFriendPlan(fp);
    notify({ kind: 'invite', type: p.type, rsvp: true, planId: p.id, title: `👀 ${fp.by} a vu que tu es dispo`, body: `${TYPES[p.type].e} ${fp.title} · ${fmtWhen(p.when)}` });
    simulateCrowd(p.id, false);
  });
}

/* ---------- Actions ---------- */
function answer(id, s, { quiet = false } = {}) {
  const p = plan(id);
  if (!p || !S.me) return;
  setResponse(id, me(), s);
  p.seen = true;
  save();
  const st = myState(p);
  if (!quiet) {
    if (st && st.s === 'attente') toast(`⏳ C’est complet : tu es n°${st.rank} sur la liste d’attente`);
    else if (s === 'oui') toast('🙌 Trop bien, l’orga est au courant');
    else if (s === 'peut_etre') toast('🤔 Noté, tu hésites');
    else toast('😴 Noté, une prochaine fois');
  }
  if (st && st.s === 'attente' && p.demoWaitlist) scheduleDemoCancellation(id);
  render();
}
function go(name, planId = null) {
  view = { name, planId, confirm: null, calOpen: false, shareOpen: false };
  if (planId) { const p = plan(planId); if (p && !p.seen) { p.seen = true; save(); } }
  render(true);
}

/* Agenda */
const icsDate = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
function icsFor(p) {
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ce soir//Demo//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${p.id}@cesoir.demo`,
    `DTSTAMP:${icsDate(now())}`,
    `DTSTART:${icsDate(p.when)}`,
    `DTEND:${icsDate(p.when + 3 * HOUR)}`,
    `SUMMARY:${icsText(TYPES[p.type].e + ' ' + p.title)}`,
    p.location ? `LOCATION:${icsText(p.location)}` : '',
    p.note ? `DESCRIPTION:${icsText(p.note)}` : '',
    'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(p.title)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].filter(Boolean).join('\r\n');
}
function downloadIcs(p) {
  const blob = new Blob([icsFor(p)], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = (p.title.normalize('NFD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'soiree') + '.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast('📅 Fichier agenda créé');
}
function googleCalUrl(p) {
  const q = new URLSearchParams({ action: 'TEMPLATE', text: TYPES[p.type].e + ' ' + p.title, dates: icsDate(p.when) + '/' + icsDate(p.when + 3 * HOUR), details: p.note || '', location: p.location || '' });
  return 'https://calendar.google.com/calendar/render?' + q.toString();
}

/* Partage */
function planShareText(p) {
  return `${TYPES[p.type].e} ${p.title}\n🕗 ${fmtWhen(p.when)}${p.location ? '\n📍 ' + p.location : ''}\nTu viens ? Réponds sur Ce soir ?`;
}
async function shareText(title, text, fallbackOpen) {
  if (navigator.share) {
    try { await navigator.share({ title, text, url: appUrl() }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  fallbackOpen();
}

/* Photo de profil, réduite à 128 px pour rester légère */
function readPhoto(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const size = 128;
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      c.getContext('2d').drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('image illisible')); };
    img.src = url;
  });
}

/* ---------- Écrans ---------- */
let view = { name: S.me ? 'home' : 'onboard', planId: null, confirm: null, calOpen: false, shareOpen: false };
let obEmoji = '😎';
let obPhoto = null;

function renderOnboard() {
  return `<div class="screen onboard no-fab">
    <div class="hero-ob">
      <div class="brand">Ce soir<span> ?</span></div>
      <h1>Qui passe <em>chez moi</em> ? Qui <i>sort</i> ?</h1>
      <p>Propose un plan en 10 secondes : tes potes reçoivent une notif et répondent en un tap. Fini les messages noyés dans WhatsApp.</p>
    </div>
    <div class="field"><label class="label" for="ob-name">Ton prénom</label>
      <input type="text" id="ob-name" maxlength="20" placeholder="Ex. Sam" autocomplete="given-name" enterkeyhint="go"></div>
    <div class="field"><span class="label">Ta tête</span>
      <div class="emojis">
        <label class="photo-pick ${obPhoto ? 'on' : ''}" title="Choisir une photo">
          <input type="file" id="ob-photo" accept="image/*" hidden>${obPhoto ? `<img src="${esc(obPhoto)}" alt="Ta photo">` : '📷'}
        </label>
        ${EMOJIS.map((e) => `<button type="button" data-act="emoji" data-e="${e}" class="${!obPhoto && e === obEmoji ? 'on' : ''}" aria-label="Avatar ${e}">${e}</button>`).join('')}
      </div></div>
    <div class="field"><label class="label" for="ob-code">Code du groupe</label>
      <input type="text" id="ob-code" value="${GROUP.code}" maxlength="6" autocapitalize="characters" style="text-transform:uppercase;letter-spacing:.15em">
      <span class="hint">Pour la démo, le code de « ${GROUP.name} » est déjà rempli.</span></div>
    <p class="err" id="ob-err" hidden></p>
    <button class="btn primary" data-act="join">Rejoindre la bande</button>
    <a class="hint" href="../" style="text-align:center">C’est la démo. La vraie app, avec tes potes, c’est par ici →</a>
  </div>`;
}

function dispoStrip() {
  const mine = S.dispo.me > now();
  const others = Object.entries(S.dispo.friends).filter(([, t]) => t > now()).map(([n]) => n);
  let sub;
  if (mine) sub = others.length ? `${others.join(' et ')} aussi. Tes potes te voient jusqu’à 5h.` : 'Tes potes te voient jusqu’à 5h.';
  else sub = others.length ? `${others.join(' et ')} ${others.length > 1 ? 'sont' : 'est'} dispo ce soir` : 'Préviens la bande sans organiser toi-même';
  return `<button class="dispo ${mine ? 'on' : ''}" data-act="dispo" aria-pressed="${mine}">
    <span class="dispo-emoji">🙋</span>
    <span class="dispo-text"><b>${mine ? 'Tu es dispo ce soir' : 'Dispo ce soir ?'}</b><small>${esc(sub)}</small></span>
    ${others.length ? `<span class="avatars">${others.map((n) => av(n)).join('')}</span>` : ''}
    <span class="switch" data-on="${mine}" aria-hidden="true"></span>
  </button>`;
}

function welcomeCard() {
  if (S.tipDone) return '';
  const ns = notifStatus();
  const inst = installState();
  const notifBtn = ns === 'default' ? '<button class="btn sm" data-act="notif-enable">🔔 Activer les notifs</button>' : '';
  const installBtn = inst === 'prompt' ? '<button class="btn sm" data-act="install">📲 Installer l’app</button>' : '';
  const iosHint = inst === 'ios' ? '<span class="hint">Sur iPhone : touche Partager puis « Sur l’écran d’accueil » pour l’installer.</span>' : '';
  return `<section class="welcome" aria-label="Mode démo">
    <h2>👋 Bienvenue dans la démo</h2>
    <button class="close" data-act="tip-close" aria-label="Fermer">✕</button>
    <ol>
      <li>Réponds à une invitation en un tap</li>
      <li>Propose un plan et regarde les réponses arriver</li>
      <li>Active « Dispo ce soir » pour voir ce qui se passe</li>
    </ol>
    ${notifBtn || installBtn ? `<div class="actions">${notifBtn}${installBtn}</div>` : ''}
    ${iosHint}
  </section>`;
}

function planCard(p) {
  const t = TYPES[p.type];
  const ro = roster(p);
  const mine = myState(p);
  const own = p.by === me();
  const rel = relative(p.when);
  const left = p.max ? p.max - ro.confirmed.length : null;
  const places = p.max ? (ro.full ? ' · complet' : ` · ${plural(left, 'place restante', 'places restantes')}`) : '';
  const freeItems = p.items.filter((i) => !i.by).length;
  const count = ro.confirmed.length ? plural(ro.confirmed.length, 'vient', 'viennent') : 'Personne encore';
  let status = '';
  if (own) status = '<span class="status own">Ton plan</span>';
  else if (mine && mine.s === 'attente') status = `<span class="status attente">⏳ Attente n°${mine.rank}</span>`;
  else if (mine) status = `<span class="status ${mine.s}">${STATUS[mine.s].e} ${STATUS[mine.s].l}</span>`;
  const quick = !own && !mine
    ? `<div class="quick">${Object.entries(STATUS).map(([k, s]) => {
      const full = k === 'oui' && ro.full;
      return `<button data-act="quick" data-s="${k}" data-id="${p.id}" class="q-${k} ${full ? 'full' : ''}">${full ? '⏳ Liste d’attente' : `${s.e} ${s.l}`}</button>`;
    }).join('')}</div>`
    : '';
  return `<article class="card ${p.type}">
    <a class="card-main" href="?plan=${p.id}" data-act="open" data-id="${p.id}">
      <div class="row"><span class="chip">${t.e} ${t.l}</span>${status || (!p.seen ? '<span class="new-dot" aria-label="Nouveau"></span>' : '')}</div>
      <h3>${esc(p.title)}</h3>
      <div class="meta"><span>🕗 ${fmtWhen(p.when)}${rel ? ` <span class="rel">· ${rel}</span>` : ''}</span>${p.location ? `<span>📍 ${esc(p.location)}</span>` : ''}</div>
      <div class="row people-row">
        <span class="avatars">${ro.confirmed.slice(0, 5).map((n) => av(n)).join('')}</span>
        <span class="muted small">${count}${places}</span>
        ${freeItems ? `<span class="mini">🧺 ${freeItems} à ramener</span>` : ''}
      </div>
    </a>
    ${quick}
  </article>`;
}

function renderHome() {
  const list = upcoming();
  const groups = [
    ['Aujourd’hui', list.filter((p) => p.when < dayStart(1))],
    ['Demain', list.filter((p) => p.when >= dayStart(1) && p.when < dayStart(2))],
    ['Plus tard', list.filter((p) => p.when >= dayStart(2))],
  ];
  const waiting = list.filter((p) => p.by !== me() && !p.responses[me()]).length;
  return `<div class="screen">
    <header class="top">
      <div class="top-left"><div class="brand">Ce soir<span> ?</span></div><span class="group-pill">👥 ${GROUP.name} · ${FRIENDS.length + 1} potes</span></div>
      <button class="icon-btn" data-act="settings" aria-label="Réglages">⚙️</button>
    </header>
    ${dispoStrip()}
    ${welcomeCard()}
    ${waiting ? `<p class="pending">👋 ${plural(waiting, 'plan attend', 'plans attendent')} ta réponse</p>` : ''}
    ${!list.length ? '<div class="empty"><b>Calme plat pour l’instant</b><span>Lance un plan : tes potes recevront une notif.</span></div>' : ''}
    ${groups.filter(([, ps]) => ps.length).map(([label, ps]) => `<div class="section-title"><span class="label">${label}</span></div>${ps.map(planCard).join('')}`).join('')}
  </div>
  <button class="fab" data-act="new">+ Proposer un plan</button>`;
}

function renderPlan() {
  const p = plan(view.planId);
  if (!p) { view = { name: 'home', planId: null }; return renderHome(); }
  const t = TYPES[p.type];
  const own = p.by === me();
  const ro = roster(p);
  const mine = myState(p);
  const rel = relative(p.when);
  const maps = p.location ? (/^https?:\/\//i.test(p.location) ? p.location : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.location)) : '';
  const confirmedMe = ro.confirmed.includes(me());
  const silent = FRIENDS.length + 1 - Object.keys(p.responses).length;

  const rsvp = own ? '' : `
    <span class="label">Ta réponse</span>
    <div class="rsvp">${Object.entries(STATUS).map(([k, s]) => {
      const waiting = mine && mine.s === 'attente';
      const on = mine && (mine.s === k || (k === 'oui' && waiting));
      let e = s.e, l = s.l;
      if (k === 'oui' && waiting) { e = '⏳'; l = 'En attente'; }
      else if (k === 'oui' && ro.full && !on) { e = '⏳'; l = 'Liste d’attente'; }
      return `<button data-act="rsvp" data-s="${k}" class="${k} ${on ? 'on' : ''} ${k === 'oui' && waiting ? 'attente' : ''}" aria-pressed="${!!on}"><span class="e">${e}</span>${l}</button>`;
    }).join('')}</div>
    ${mine && mine.s === 'attente' ? `<p class="wait-note">⏳ C’est complet : tu es n°${mine.rank} sur la liste d’attente. Si une place se libère, tu passes devant et on te prévient.</p>` : ''}`;

  const row = (n, tag, cls = '') => `<div class="person">${av(n, 'md')}<span class="pname">${who(n)}${n === p.by ? ' <span class="muted">· organise</span>' : ''}</span><span class="st ${cls}">${tag}</span></div>`;
  const people = [
    ...ro.confirmed.map((n) => row(n, '🙌 Vient')),
    ...ro.waitlist.map((n, i) => row(n, `⏳ Attente n°${i + 1}`, 'wait')),
    ...ro.maybe.map((n) => row(n, '🤔 Peut-être')),
    ...ro.no.map((n) => row(n, '😴 Pas dispo')),
  ].join('');

  const done = p.items.filter((i) => i.by).length;
  const items = `
    <div class="section-title"><span class="label">🧺 Qui ramène quoi${p.items.length ? ` · ${done}/${p.items.length}` : ''}</span></div>
    ${p.items.length ? `<ul class="items">${p.items.map((it) => {
      let right;
      if (!it.by) right = `<button class="btn sm" data-act="claim" data-id="${it.id}">Je m’en charge</button>`;
      else if (isMe(it.by)) right = `<button class="btn sm on" data-act="unclaim" data-id="${it.id}" aria-label="Ne plus ramener ${esc(it.label)}">C’est toi ✓</button>`;
      else right = `<span class="who">${av(it.by, 'xs')}${esc(it.by)}</span>`;
      return `<li class="item ${it.by ? 'done' : ''}"><span class="item-label">${esc(it.label)}</span>${right}</li>`;
    }).join('')}</ul>` : '<span class="muted small">Rien de prévu. Ajoute ce qui manque, chacun choisit ce qu’il ramène.</span>'}
    <form class="composer" data-form="item"><input type="text" id="item-input" maxlength="40" placeholder="Ajouter un truc à ramener…" autocomplete="off" aria-label="Ajouter un truc à ramener"><button class="btn" type="submit">Ajouter</button></form>`;

  const tools = `
    <div class="tools">
      <button class="tool ${view.calOpen ? 'on' : ''}" data-act="cal" aria-expanded="${view.calOpen}">📅 Agenda</button>
      <button class="tool" data-act="share">📤 Inviter quelqu’un</button>
    </div>
    ${view.calOpen ? `<div class="subtools"><a class="tool" href="${esc(googleCalUrl(p))}" target="_blank" rel="noopener">Google Agenda</a><button class="tool" data-act="ics">iPhone, Outlook (.ics)</button></div>` : ''}
    ${view.shareOpen ? `<div class="subtools"><a class="tool" href="https://wa.me/?text=${encodeURIComponent(planShareText(p) + '\n' + appUrl())}" target="_blank" rel="noopener">WhatsApp</a><button class="tool" data-act="copy-plan">Copier le texte</button></div>` : ''}`;

  const comments = p.comments.map((c) => c.sys
    ? `<div class="sys">${esc(c.body)} · ${ago(c.t)}</div>`
    : `<div class="comment ${isMe(c.by) ? 'mine' : ''}">${av(c.by)}<div class="bubble"><b>${who(c.by)} · ${ago(c.t)}</b>${esc(c.body)}</div></div>`).join('');

  const ownerActions = !own ? '' : view.confirm === 'cancel'
    ? `<div class="confirm-row"><span>Annuler le plan pour tout le monde ?</span><button class="btn sm" data-act="cancel-yes" style="color:var(--neon)">Oui, annuler</button><button class="btn sm" data-act="cancel-no">Non</button></div>`
    : `<div class="owner-actions"><button class="btn" data-act="edit">✏️ Modifier</button><button class="danger" data-act="cancel-ask">Annuler le plan</button></div>`;

  return `<div class="screen no-fab tc-${p.type}">
    <div class="detail-head"><button class="back" data-act="back">← Retour</button></div>
    <div class="hero">
      <span class="chip" style="align-self:flex-start">${t.e} ${t.l}</span>
      <h2>${esc(p.title)}</h2>
      <div class="row start">${av(p.by)}<span class="muted small">Proposé par ${own ? 'toi' : esc(p.by)} · ${ago(p.createdAt)}</span></div>
    </div>
    <div class="info">
      <div><span>🕗</span><span>${fmtWhen(p.when)}${rel ? ` <span class="rel">· ${rel}</span>` : ''}</span></div>
      ${p.location ? `<div><span>📍</span><a href="${esc(maps)}" target="_blank" rel="noopener">${esc(p.location)}</a></div>` : ''}
      ${p.max ? `<div><span>🪑</span><span>${ro.confirmed.length}/${p.max} places${ro.full ? ' · complet' : ''}${ro.waitlist.length ? ` · ${ro.waitlist.length} en attente` : ''}</span></div>` : ''}
      ${confirmedMe && S.settings.rappels && p.when > now() ? `<div><span>⏰</span><span>Rappel 1 h avant (${fmtHour(p.when - HOUR)})</span></div>` : ''}
    </div>
    ${p.note ? `<div class="note">${esc(p.note)}</div>` : ''}
    ${rsvp}
    <div class="section-title"><span class="label">Qui vient · ${ro.confirmed.length}${p.max ? '/' + p.max : ''}</span>${silent > 0 ? `<span class="muted small">${plural(silent, 'n’a pas répondu', 'n’ont pas répondu')}</span>` : ''}</div>
    <div class="people">${people || '<span class="muted small">Personne n’a encore répondu.</span>'}</div>
    ${items}
    ${tools}
    <div class="section-title"><span class="label">Discussion · ${p.comments.filter((c) => !c.sys).length}</span></div>
    <div class="comments">${comments || '<span class="muted small">Une question, un truc à dire ? C’est ici.</span>'}</div>
    <form class="composer" data-form="comment"><input type="text" id="comment-input" maxlength="300" placeholder="J’arrive vers 21h…" autocomplete="off" aria-label="Écrire un message"><button class="btn" type="submit">Envoyer</button></form>
    ${ownerActions}
  </div>`;
}

function renderSettings() {
  const sw = (key, title, sub) => `<div class="setting"><div><b>${title}</b><small>${sub}</small></div><button class="switch" role="switch" aria-checked="${!!S.settings[key]}" data-act="toggle" data-key="${key}" aria-label="${title}"></button></div>`;
  const ns = notifStatus();
  const permText = {
    granted: ['granted', 'Activées sur cet appareil'],
    denied: ['denied', 'Bloquées : réactive-les dans les réglages du navigateur'],
    default: ['', 'Pas encore activées'],
    'ios-install': ['', 'Sur iPhone, installe d’abord l’app sur l’écran d’accueil'],
    unsupported: ['', 'Ce navigateur ne gère pas les notifs'],
  }[ns];
  const inst = installState();
  const installRow = {
    installed: '<div class="setting"><div><b>📲 App installée</b><small>Elle s’ouvre depuis ton écran d’accueil, comme une vraie app.</small></div></div>',
    prompt: '<div class="setting"><div><b>📲 Installer l’app</b><small>Une icône sur l’écran d’accueil, sans passer par un store.</small></div><button class="btn sm" data-act="install">Installer</button></div>',
    ios: '<div class="setting"><div><b>📲 Installer sur iPhone</b><small>Dans Safari : touche Partager, puis « Sur l’écran d’accueil ».</small></div></div>',
    none: '<div class="setting"><div><b>📲 Installer l’app</b><small>Ouvre cette page sur ton téléphone (Chrome ou Safari) pour l’ajouter à l’écran d’accueil.</small></div></div>',
  }[inst];
  return `<div class="screen no-fab">
    <button class="back" data-act="back">← Retour</button>
    <h2 style="font-size:28px;font-weight:800">Réglages</h2>
    <div class="setting">
      <div class="profile">${av(me(), 'lg')}<div><b>${esc(me())}</b><small>Membre de ${GROUP.name}</small></div></div>
      <div class="profile-actions">
        <label class="btn sm" for="set-photo" style="cursor:pointer">📷 Photo</label>
        <input type="file" id="set-photo" accept="image/*" hidden>
        ${S.me.photo ? '<button class="btn sm" data-act="photo-remove">Retirer</button>' : ''}
      </div>
    </div>

    <span class="label">Notifications</span>
    <div class="setting"><div><b>🔔 Sur ce téléphone</b><span class="perm ${permText[0]}">${permText[1]}</span></div>${ns === 'default' ? '<button class="btn sm" data-act="notif-enable">Activer</button>' : ''}</div>
    ${sw('posee', '🛋️ Soirées posées', 'Apéros, dîners, jeux chez quelqu’un')}
    ${sw('sortie', '🍻 Sorties', 'Bars, restos, ciné, concerts')}
    ${sw('rappels', '⏰ Rappel 1 h avant', 'Pour les plans où tu as dit « je viens »')}
    ${sw('dnd', '🔕 Ne pas déranger', 'Plus aucune notif tant que c’est activé')}

    <span class="label">App</span>
    ${installRow}

    <span class="label">Inviter des potes</span>
    <div class="setting"><div><small>Code de ${GROUP.name}</small><span class="code">${GROUP.code}</span></div><div class="profile-actions"><button class="btn sm" data-act="copy-code">Copier</button><button class="btn sm" data-act="invite">Partager</button></div></div>

    <span class="label">Tester la démo</span>
    <button class="btn" data-act="sim-plan">🔔 Un pote propose un plan</button>
    <button class="btn" data-act="sim-real" ${ns === 'granted' ? '' : 'disabled'}>📳 Vraie notif dans 8 s (quitte l’app)</button>
    ${ns === 'granted' ? '' : '<span class="hint">Active d’abord les notifs pour tester une vraie notification.</span>'}
    ${view.confirm === 'reset'
      ? '<div class="confirm-row"><span>Tout effacer et recommencer ?</span><button class="btn sm" data-act="reset-yes" style="color:var(--neon)">Oui, effacer</button><button class="btn sm" data-act="reset-no">Non</button></div>'
      : '<button class="btn" data-act="reset-ask">↺ Tout remettre à zéro</button>'}
    <p class="foot">Démo v2 · les potes et leurs réponses sont simulés · tes données restent sur cet appareil. <a href="../">Utiliser la vraie app avec tes potes →</a></p>
  </div>`;
}

function render(resetScroll) {
  const app = $('#app');
  const prev = app.querySelector('.screen');
  const scroll = prev && !resetScroll ? prev.scrollTop : 0;
  const active = document.activeElement;
  const keep = active && active.id && app.contains(active) && active.tagName === 'INPUT' && active.type === 'text'
    ? { id: active.id, v: active.value, s: active.selectionStart } : null;
  if (!S.me) view.name = 'onboard';
  app.innerHTML = view.name === 'onboard' ? renderOnboard()
    : view.name === 'plan' ? renderPlan()
      : view.name === 'settings' ? renderSettings()
        : renderHome();
  const scr = app.querySelector('.screen');
  if (scr) scr.scrollTop = scroll;
  if (keep) {
    const el = document.getElementById(keep.id);
    if (el) { el.value = keep.v; el.focus({ preventScroll: true }); try { el.setSelectionRange(keep.s, keep.s); } catch (e) { /* champ sans curseur */ } }
  }
}

// Réaffiche l'inscription sans perdre ce qui a déjà été tapé.
function rerenderOnboard() {
  const name = $('#ob-name') ? $('#ob-name').value : '';
  const code = $('#ob-code') ? $('#ob-code').value : GROUP.code;
  render();
  if ($('#ob-name')) $('#ob-name').value = name;
  if ($('#ob-code')) $('#ob-code').value = code;
}

/* ---------- Feuille « Proposer un plan » ---------- */
let draft = null;
let lastFocus = null;
function openSheet(editId) {
  const p = editId ? plan(editId) : null;
  if (p) {
    const key = ['soir', 'demain', 'weekend'].find((k) => shortcut(k).day === dayStart(0, p.when)) || 'autre';
    draft = { editId, type: p.type, title: p.title, whenKey: key, day: dayStart(0, p.when), time: hhmm(p.when), timeTouched: true, location: p.location || '', max: p.max ? String(p.max) : '', note: p.note || '', items: p.items.map((i) => ({ ...i })), err: '' };
  } else {
    const sc = shortcut('soir');
    draft = { editId: null, type: 'posee', title: '', whenKey: 'soir', day: sc.day, time: sc.time, timeTouched: false, location: '', max: '', note: '', items: [], err: '' };
  }
  lastFocus = document.activeElement;
  renderSheet();
  $('#scrim').classList.add('show');
  $('#sheet').classList.add('show');
  $('#app').inert = true;
  setTimeout(() => { const i = $('#d-title'); if (i) i.focus({ preventScroll: true }); }, 320);
}
function closeSheet() {
  if (!$('#sheet').classList.contains('show')) return;
  $('#scrim').classList.remove('show');
  $('#sheet').classList.remove('show');
  $('#app').inert = false;
  if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
}
const draftWhen = () => withTime(draft.day, draft.time);
function whenSummary() {
  const w = draftWhen();
  const rel = relative(w);
  return `→ <b>${fmtWhen(w)}</b>${rel ? ' · ' + rel : ''}`;
}
function syncDraft() {
  const g = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
  if (!$('#d-title')) return;
  draft.title = g('d-title');
  draft.location = g('d-loc');
  draft.max = g('d-max');
  draft.note = g('d-note');
}
function renderSheet() {
  const editing = !!draft.editId;
  const labels = draft.items.map((i) => i.label);
  const custom = draft.items.filter((i) => !ITEM_IDEAS.includes(i.label));
  $('#sheet').innerHTML = `
    <div class="grab"></div>
    <div class="row"><h2 id="sheet-title" style="font-size:24px;font-weight:800">${editing ? 'Modifier le plan' : 'Proposer un plan'}</h2><button class="icon-btn" data-act="sheet-close" aria-label="Fermer">✕</button></div>
    <div class="types">${Object.entries(TYPES).map(([k, t]) => `<button class="type-btn ${k} ${draft.type === k ? 'on' : ''}" data-act="type" data-t="${k}" aria-pressed="${draft.type === k}"><span class="e">${t.e}</span><b>${t.l}</b><small>${t.s}</small></button>`).join('')}</div>
    <div class="field"><label class="label" for="d-title">C’est quoi le plan ?</label>
      <input type="text" id="d-title" maxlength="80" placeholder="${esc(IDEAS[draft.type][0])}" value="${esc(draft.title)}">
      <div class="chips">${IDEAS[draft.type].map((i) => `<button class="pick" data-act="idea" data-v="${esc(i)}">${esc(i)}</button>`).join('')}</div></div>
    <div class="field"><span class="label">Quand ?</span>
      <div class="when-line">
        ${[['soir', 'Ce soir'], ['demain', 'Demain'], ['weekend', 'Ce week-end'], ['autre', '📅 Autre jour']].map(([k, l]) => `<button class="pick ${draft.whenKey === k ? 'on' : ''}" data-act="when" data-k="${k}">${l}</button>`).join('')}
      </div>
      <div class="when-line">
        ${draft.whenKey === 'autre' ? `<input type="date" id="d-date" value="${isoDay(draft.day)}" min="${isoDay(dayStart(0))}" aria-label="Date">` : ''}
        <input type="time" id="d-time" value="${draft.time}" aria-label="Heure">
        <span class="when-sum" id="d-sum">${whenSummary()}</span>
      </div></div>
    <div class="field"><label class="label" for="d-loc">Où ? <span class="opt">(optionnel)</span></label>
      <input type="text" id="d-loc" maxlength="120" placeholder="${draft.type === 'posee' ? 'Chez moi, 3e étage' : 'Adresse ou lien Google Maps'}" value="${esc(draft.location)}"></div>
    <div class="two">
      <div class="field"><label class="label" for="d-max">Places max</label><input type="number" id="d-max" min="1" max="99" placeholder="Illimité" value="${esc(draft.max)}" inputmode="numeric"></div>
      <div class="field"><span class="label">Envoyé à</span><span class="avatars" style="padding-top:9px">${FRIENDS.map((f) => av(f.n)).join('')}</span></div>
    </div>
    <div class="field"><span class="label">Qui ramène quoi ? <span class="opt">(optionnel)</span></span>
      <div class="chips">
        ${ITEM_IDEAS.map((i) => `<button class="pick ${labels.includes(i) ? 'on' : ''}" data-act="item-toggle" data-v="${esc(i)}" aria-pressed="${labels.includes(i)}">${esc(i)}</button>`).join('')}
        ${custom.map((i) => `<button class="pick on x" data-act="item-remove" data-id="${esc(i.id)}" aria-label="Retirer ${esc(i.label)}">${esc(i.label)}</button>`).join('')}
      </div>
      <div class="composer"><input type="text" id="d-item" maxlength="40" placeholder="Autre chose… (ex. 🎲 Un jeu)" autocomplete="off" aria-label="Ajouter un truc à ramener"><button class="btn" data-act="item-add">Ajouter</button></div>
    </div>
    <div class="field"><label class="label" for="d-note">Un petit mot ? <span class="opt">(optionnel)</span></label>
      <textarea id="d-note" maxlength="300" placeholder="Ramenez à boire, je gère la bouffe">${esc(draft.note)}</textarea></div>
    <p class="err" id="d-err" ${draft.err ? '' : 'hidden'}>${esc(draft.err)}</p>
    <button class="btn primary" data-act="send">${editing ? 'Enregistrer les modifs' : 'Envoyer aux potes 🚀'}</button>`;
}
function addDraftItem() {
  const input = $('#d-item');
  const label = input.value.trim();
  if (!label) return;
  syncDraft();
  if (!draft.items.some((i) => i.label.toLowerCase() === label.toLowerCase())) draft.items.push({ id: newId('i'), label, by: null });
  renderSheet();
  $('#d-item').focus();
}
function submitDraft() {
  syncDraft();
  const title = draft.title.trim();
  const when = draftWhen();
  if (!title) draft.err = 'Donne un nom à ton plan, même court.';
  else if (when < now() - 10 * MIN) draft.err = 'Cette heure est déjà passée : choisis plus tard.';
  else draft.err = '';
  if (draft.err) { renderSheet(); (title ? $('#d-time') : $('#d-title')).focus(); return; }
  const maxN = parseInt(draft.max, 10);
  const max = maxN > 0 ? Math.min(maxN, 99) : null;
  const location = draft.location.trim();
  const note = draft.note.trim();
  if (draft.editId) {
    const p = plan(draft.editId);
    if (!p) { closeSheet(); return; }
    const changes = [];
    if (p.when !== when) changes.push('nouvelle heure : ' + fmtWhen(when));
    if ((p.location || '') !== location) changes.push(location ? 'nouveau lieu : ' + location : 'lieu retiré');
    if (p.title !== title) changes.push('nouveau nom');
    if (p.max !== max) changes.push(max ? `${max} places` : 'places illimitées');
    if (p.when !== when) p.reminded = false;
    Object.assign(p, { type: draft.type, title, when, location, max, note, items: draft.items });
    if (changes.length) p.comments.push({ sys: true, body: `📝 ${me()} a modifié le plan : ${changes.join(', ')}`, t: now() });
    save();
    closeSheet();
    go('plan', p.id);
    toast(changes.length ? '✏️ Modifié : les potes sont prévenus' : 'Modifications enregistrées');
    return;
  }
  const p = {
    id: newId('m'), type: draft.type, title, when, location, max, note, by: me(),
    responses: { [me()]: { s: 'oui', t: now() } }, items: draft.items, comments: [],
    seen: true, reminded: false, createdAt: now(),
  };
  S.plans.push(p);
  save();
  closeSheet();
  go('plan', p.id);
  toast(`🔔 Notif envoyée à ${FRIENDS.length} potes`);
  simulateCrowd(p.id, true);
}

/* ---------- Événements ---------- */
const ACTIONS = {
  emoji(el) { obEmoji = el.dataset.e; obPhoto = null; rerenderOnboard(); },
  join() {
    const name = $('#ob-name').value.trim().replace(/\s+/g, ' ');
    const code = $('#ob-code').value.trim().toUpperCase();
    const err = $('#ob-err');
    const fail = (msg, field) => { err.textContent = msg; err.hidden = false; $(field).focus(); };
    if (!name) return fail('Mets ton prénom pour que tes potes te reconnaissent.', '#ob-name');
    if (FRIENDS.some((f) => f.n.toLowerCase() === name.toLowerCase())) return fail(`« ${name} » est déjà pris dans la bande. Ajoute une initiale (ex. ${name} B.).`, '#ob-name');
    if (code !== GROUP.code) return fail(`Code inconnu. Pour la démo, utilise ${GROUP.code}.`, '#ob-code');
    S.me = { prenom: name, emoji: obEmoji, photo: obPhoto };
    save();
    go('home');
    toast(`Bienvenue dans ${GROUP.name} 🎉`);
    later(6000, friendProposes);
  },
  open(el) { go('plan', el.dataset.id); },
  quick(el) { answer(el.dataset.id, el.dataset.s); },
  rsvp(el) { answer(view.planId, el.dataset.s); },
  new() { openSheet(); },
  settings() { go('settings'); },
  back() { go('home'); },
  dispo() { toggleDispo(); },
  'tip-close'() { S.tipDone = true; save(); render(); },
  'notif-enable'() { enableNotifs(); },
  install() { doInstall(); },
  claim(el) {
    const p = plan(view.planId);
    const it = p && p.items.find((i) => i.id === el.dataset.id);
    if (!it || it.by) return;
    it.by = me();
    save(); render();
    toast(`👍 Tu ramènes ${it.label}`);
  },
  unclaim(el) {
    const p = plan(view.planId);
    const it = p && p.items.find((i) => i.id === el.dataset.id);
    if (!it || !isMe(it.by)) return;
    it.by = null;
    save(); render();
  },
  cal() { view.calOpen = !view.calOpen; view.shareOpen = false; render(); },
  ics() { const p = plan(view.planId); if (p) downloadIcs(p); },
  share() {
    const p = plan(view.planId);
    if (!p) return;
    shareText(p.title, planShareText(p), () => { view.shareOpen = !view.shareOpen; view.calOpen = false; render(); });
  },
  'copy-plan'() { const p = plan(view.planId); if (p) copyText(planShareText(p) + '\n' + appUrl(), '📋 Texte copié, colle-le où tu veux'); },
  edit() { openSheet(view.planId); },
  'cancel-ask'() { view.confirm = 'cancel'; render(); },
  'cancel-no'() { view.confirm = null; render(); },
  'cancel-yes'() {
    S.plans = S.plans.filter((p) => p.id !== view.planId);
    save();
    go('home');
    toast('Plan annulé : les potes sont prévenus');
  },
  toggle(el) { const k = el.dataset.key; S.settings[k] = !S.settings[k]; save(); render(); },
  'copy-code'() { copyText(GROUP.code, '📋 Code copié'); },
  invite() {
    const text = `Rejoins « ${GROUP.name} » sur Ce soir ? 🌙 Le code du groupe : ${GROUP.code}`;
    shareText('Ce soir ?', text, () => copyText(text + '\n' + appUrl(), '📋 Invitation copiée, colle-la dans WhatsApp'));
  },
  'sim-plan'() { go('home'); later(2500, friendProposes); toast('Une invitation arrive dans 3 s…'); },
  'sim-real'() { toast('📳 Quitte l’app ou verrouille ton tel : notif dans 8 s'); later(8000, friendProposes); },
  'photo-remove'() { S.me.photo = null; save(); render(); },
  'reset-ask'() { view.confirm = 'reset'; render(); },
  'reset-no'() { view.confirm = null; render(); },
  'reset-yes'() {
    clearTimers();
    hideBanner();
    closeSheet();
    dispoTriggered = false;
    S = freshState();
    save();
    obPhoto = null;
    obEmoji = '😎';
    go('onboard');
  },
  nopen(el) { if (plan(el.dataset.id)) { hideBanner(); closeSheet(); go('plan', el.dataset.id); } },
  nrsvp(el) {
    const s = el.dataset.s;
    answer(el.dataset.id, s, { quiet: true });
    const p = plan(el.dataset.id);
    const st = p && myState(p);
    const box = $('#notif .nactions');
    if (box) box.outerHTML = `<div class="ndone">${st && st.s === 'attente' ? `⏳ Complet : tu es n°${st.rank} sur liste d’attente` : `C’est noté : ${STATUS[s].l} ${STATUS[s].e}`}</div>`;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(hideBanner, 1800);
  },
  'sheet-close'() { closeSheet(); },
  type(el) { syncDraft(); draft.type = el.dataset.t; renderSheet(); },
  idea(el) { syncDraft(); draft.title = el.dataset.v; draft.err = ''; renderSheet(); },
  when(el) {
    syncDraft();
    const k = el.dataset.k;
    draft.whenKey = k;
    if (k !== 'autre') {
      const sc = shortcut(k);
      draft.day = sc.day;
      if (!draft.timeTouched || withTime(sc.day, draft.time) < now()) draft.time = sc.time;
    } else if (draft.day < dayStart(2)) {
      draft.day = dayStart(2);
    }
    renderSheet();
  },
  'item-toggle'(el) {
    syncDraft();
    const label = el.dataset.v;
    const i = draft.items.findIndex((x) => x.label === label);
    if (i >= 0) draft.items.splice(i, 1);
    else draft.items.push({ id: newId('i'), label, by: null });
    renderSheet();
  },
  'item-remove'(el) { syncDraft(); draft.items = draft.items.filter((x) => x.id !== el.dataset.id); renderSheet(); },
  'item-add'() { addDraftItem(); },
  send() { submitDraft(); },
};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  if (!ACTIONS[act]) return;
  if (el.tagName === 'A' && !el.target) e.preventDefault();
  ACTIONS[act](el, e);
});
$('#scrim').addEventListener('click', closeSheet);

document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  const p = plan(view.planId);
  if (!p) return;
  if (form.dataset.form === 'comment') {
    const input = $('#comment-input');
    const body = input.value.trim();
    if (!body) return;
    p.comments.push({ by: me(), body, t: now() });
    input.value = '';
    save();
    render();
    const scr = $('#app .screen');
    if (scr) scr.scrollTop = scr.scrollHeight;
    $('#comment-input').focus({ preventScroll: true });
  } else if (form.dataset.form === 'item') {
    const input = $('#item-input');
    const label = input.value.trim();
    if (!label) return;
    if (!p.items.some((i) => i.label.toLowerCase() === label.toLowerCase())) p.items.push({ id: newId('i'), label, by: null });
    input.value = '';
    save();
    render();
    toast('🧺 Ajouté à la liste');
  }
});

document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.id !== 'ob-photo' && t.id !== 'set-photo') return;
  const file = t.files && t.files[0];
  if (!file) return;
  try {
    const data = await readPhoto(file);
    if (t.id === 'ob-photo') {
      obPhoto = data;
      rerenderOnboard();
    } else {
      S.me.photo = data;
      save();
      render();
      toast('📷 Photo mise à jour');
    }
  } catch (err) {
    toast('Cette image ne passe pas, essaie une autre photo');
  }
});

$('#sheet').addEventListener('input', (e) => {
  if (!draft) return;
  if (e.target.id === 'd-time' && e.target.value) { draft.time = e.target.value; draft.timeTouched = true; }
  else if (e.target.id === 'd-date' && e.target.value) draft.day = fromIsoDay(e.target.value);
  else return;
  const sum = $('#d-sum');
  if (sum) sum.innerHTML = whenSummary();
});
$('#sheet').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'd-item') { e.preventDefault(); addDraftItem(); }
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { if ($('#sheet').classList.contains('show')) closeSheet(); else hideBanner(); }
  if (e.key === 'Enter' && e.target.id === 'ob-name') ACTIONS.join();
});

// Glisser la bannière vers le haut pour la fermer.
let touchY = null;
$('#notif').addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
$('#notif').addEventListener('touchmove', (e) => { if (touchY !== null && e.touches[0].clientY - touchY < -24) { hideBanner(); touchY = null; } }, { passive: true });

/* ---------- Service worker : hors ligne + clics sur les notifs ---------- */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('../sw.js').catch(() => { /* pas grave : l'app marche sans */ });
  navigator.serviceWorker.addEventListener('message', (e) => {
    const d = e.data || {};
    if (d.type !== 'notif-click' || !S.me) return;
    if (d.action && STATUS[d.action] && plan(d.planId)) answer(d.planId, d.action);
    if (d.open && plan(d.planId)) { hideBanner(); closeSheet(); go('plan', d.planId); }
  });
}

/* ---------- Horloge : rappels, statut dispo, heures relatives ---------- */
function tick() {
  if (!S.me) return;
  let changed = false;
  for (const p of S.plans) {
    if (p.reminded || !roster(p).confirmed.includes(me())) continue;
    const until = p.when - now();
    if (until > 0 && until <= HOUR) {
      p.reminded = true;
      changed = true;
      const n = roster(p).confirmed.length;
      notify({ kind: 'reminder', planId: p.id, title: `⏰ ${cap(relative(p.when))} : ${p.title}`, body: plural(n, 'personne vient', 'personnes viennent') + (p.location ? ' · 📍 ' + p.location : '') });
    }
  }
  if (S.dispo.me && S.dispo.me < now()) { S.dispo.me = 0; changed = true; }
  if (changed) save();
  if (view.name !== 'onboard' && !$('#sheet').classList.contains('show')) render();
}

/* ---------- Démarrage ---------- */
function keepDemoAlive() {
  if (!S.me) return;
  // Si tout est passé (retour quelques jours plus tard), on remet des plans de démo.
  if (!upcoming().some((p) => p.by !== me())) S.plans.push(...demoPlans());
  if (!Object.values(S.dispo.friends).some((t) => t > now())) S.dispo.friends = friendsDispo();
  S.plans = S.plans.filter((p) => p.when > now() - 3 * DAY);
  save();
}
function handleLaunch() {
  const q = new URLSearchParams(location.search);
  const id = q.get('plan');
  const rsvp = q.get('rsvp');
  const isNew = q.has('new');
  if (id || rsvp || isNew) history.replaceState(null, '', location.pathname);
  if (!S.me) return;
  if (id && plan(id)) {
    if (rsvp && STATUS[rsvp]) answer(id, rsvp);
    go('plan', id);
  } else if (isNew) {
    openSheet();
  }
}
function initQr() {
  const box = document.getElementById('qr');
  const label = document.getElementById('qr-url');
  if (!box || !label) return;
  label.textContent = appUrl().replace(/^https?:\/\//, '');
  if (!window.QRCode || !matchMedia('(min-width: 980px)').matches) return;
  try {
    new window.QRCode(box, { text: appUrl(), width: 132, height: 132, colorDark: '#17121f', colorLight: '#ffffff', correctLevel: window.QRCode.CorrectLevel.M });
  } catch (e) { box.innerHTML = ''; }
}

keepDemoAlive();
render(true);
handleLaunch();
initQr();
setInterval(tick, 30e3);
setTimeout(tick, 1500);
// En revenant sur l'app, un pote propose parfois quelque chose de nouveau.
if (S.me && now() - (S.lastFriendPlan || 0) > 30 * MIN) later(5000, friendProposes);

// Accès pour les tests automatiques
window.CeSoir = { get state() { return S; }, notify, showSystem, friendProposes, tick };

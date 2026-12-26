'use strict';
/* =====================================================================
   Ce soir ? · l'app (v3)
   La vraie version : connectée au serveur Supabase. Vrais comptes, plans
   partagés en direct avec toute la bande, vraies notifications push.
   La démo d'origine (potes simulés) vit dans le dossier demo/.
   ===================================================================== */

const CFG = self.CESOIR_CONFIG;
const sb = window.supabase.createClient(CFG.url, CFG.key, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'cesoir-session' },
});

/* ---------- Contenu ---------- */
const EMOJIS = ['😎', '🦊', '🐻', '🐸', '🐙', '🦄', '🐼', '🦖'];
const COLORS = ['#ff8a5c', '#7cc4ff', '#b892ff', '#4fd1a1', '#ffd166', '#ff9fc2', '#8be0ff', '#ffa36c'];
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
const EMAIL_DOMAIN = '@membres.cesoir.invalid';
const LS = { key: 'cesoir-cle', group: 'cesoir-bande', cache: 'cesoir-cache-v3', seen: 'cesoir-vus', tip: 'cesoir-astuce', demo: 'cesoir-demo-v2' };
const SETTING_COLS = { posee: 'notif_posee', sortie: 'notif_sortie', rappels: 'notif_rappels', dnd: 'dnd' };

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
function tonightAt(hm) { const t = withTime(dayStart(0), hm); return t > now() + 30 * MIN ? t : roundUp15(now() + 75 * MIN); }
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
const localTz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris'; } catch (e) { return 'Europe/Paris'; } };

/* ---------- Mémoire du téléphone ---------- */
function lsGet(k, fallback = null) {
  try { const v = localStorage.getItem(k); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
}
function lsSet(k, v) {
  try { if (v === null || v === undefined) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* stockage plein ou mode privé */ }
}

/* ---------- État ---------- */
const S = {
  uid: null,        // mon identifiant
  me: null,         // mon profil
  groups: [],       // mes bandes
  groupId: lsGet(LS.group),
  members: [],      // les potes de la bande affichée
  plans: [],        // ses plans
  dispo: {},        // qui est dispo ce soir : id -> heure de fin
  ready: false,     // données chargées (ou reprises du cache)
  offline: false,
  invite: null,     // invitation reçue par lien vers une autre bande
  vapid: null,      // clé publique des notifications
  pushOk: null,     // abonnement push en place sur ce téléphone ?
};
let seen = new Set(lsGet(LS.seen, []));
function markSeen(id) {
  if (seen.has(id)) return;
  seen.add(id);
  lsSet(LS.seen, [...seen].slice(-300));
}
function saveCache() {
  if (!S.uid || !S.me) return;
  lsSet(LS.cache, { uid: S.uid, me: S.me, groups: S.groups, groupId: S.groupId, members: S.members, plans: S.plans, dispo: S.dispo });
}
function loadCache(uid) {
  const c = lsGet(LS.cache);
  if (!c || !c.me || (uid && c.uid !== uid)) return false;
  Object.assign(S, { uid: c.uid, me: c.me, groups: c.groups || [], groupId: c.groupId, members: c.members || [], plans: c.plans || [], dispo: c.dispo || {}, ready: true });
  return true;
}
function resetLocal() {
  [LS.key, LS.group, LS.cache, LS.seen].forEach((k) => lsSet(k, null));
  seen = new Set();
  Object.assign(S, { uid: null, me: null, groups: [], groupId: null, members: [], plans: [], dispo: {}, ready: false, invite: null, pushOk: null });
  if (channel) { sb.removeChannel(channel); channel = null; }
}

/* ---------- Outils ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const plural = (n, one, many) => n + ' ' + (n > 1 ? many : one);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const appUrl = () => location.origin + location.pathname.replace(/index\.html$/, '');
const group = () => S.groups.find((g) => g.id === S.groupId) || null;
const inviteLink = (g) => `${appUrl()}?g=${g.invite_code}`;
const plan = (id) => S.plans.find((p) => p.id === id);
const upcoming = () => S.plans.filter((p) => p.when > now() - 4 * HOUR).sort((a, b) => a.when - b.when);
const isMe = (id) => !!S.uid && id === S.uid;

function colorFor(id) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}
function person(id) {
  if (isMe(id) && S.me) return { n: S.me.prenom, e: S.me.emoji, photo: S.me.photo, c: '#f4effb' };
  const m = S.members.find((x) => x.id === id);
  return m ? { n: m.n, e: m.e, photo: m.photo, c: colorFor(id) } : { n: 'Un ancien pote', e: '👻', c: '#a59bbb' };
}
function av(id, size = '') {
  const p = person(id);
  const inner = p.photo ? `<img src="${esc(p.photo)}" alt="">` : esc(p.e);
  return `<span class="av ${size}" style="--avc:${p.c}" title="${esc(p.n)}">${inner}</span>`;
}
const who = (id) => (isMe(id) ? 'Toi' : esc(person(id).n));

function mapPlan(p) {
  return {
    id: p.id, type: p.type, title: p.title, when: Date.parse(p.starts_at), location: p.location || '',
    max: p.max_places || null, note: p.note || '', by: p.created_by, cancelled: !!p.cancelled_at, createdAt: Date.parse(p.created_at),
    responses: Object.fromEntries((p.responses || []).map((r) => [r.user_id, { s: r.status, t: Date.parse(r.answered_at) }])),
    items: (p.items || []).map((i) => ({ id: i.id, label: i.label, by: i.claimed_by, createdBy: i.created_by })),
    comments: (p.comments || []).map((c) => ({ id: c.id, by: c.user_id, body: c.body, sys: c.kind === 'sys', t: Date.parse(c.created_at) })),
  };
}

// Qui vient, qui attend : les « oui » sont classés par heure de réponse.
function roster(p) {
  const entries = Object.entries(p.responses);
  const going = entries.filter(([, r]) => r.s === 'oui').sort((a, b) => a[1].t - b[1].t).map(([id]) => id);
  const confirmed = p.max ? going.slice(0, p.max) : going;
  return {
    confirmed,
    waitlist: p.max ? going.slice(p.max) : [],
    maybe: entries.filter(([, r]) => r.s === 'peut_etre').map(([id]) => id),
    no: entries.filter(([, r]) => r.s === 'non').map(([id]) => id),
    full: !!p.max && confirmed.length >= p.max,
  };
}
function myState(p) {
  const r = S.uid && p.responses[S.uid];
  if (!r) return null;
  if (r.s === 'oui') { const i = roster(p).waitlist.indexOf(S.uid); if (i >= 0) return { s: 'attente', rank: i + 1 }; }
  return { s: r.s };
}

let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3000);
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

/* ---------- Serveur ---------- */
const must = (r) => { if (r.error) throw r.error; return r.data; };
const netErr = (e) => !navigator.onLine || /fetch|network|load failed|timed? ?out/i.test(String((e && (e.message || e.name)) || e));
function oops(e, msg = 'Oups, ça n’a pas marché. Réessaie.') {
  console.warn(e);
  toast(netErr(e) ? '📡 Pas de réseau : réessaie dans un instant' : msg);
}
// La fonction serveur « join » : inscription, aperçu d'une invitation, suppression de compte
async function callJoin(method, body, query = '') {
  const headers = {};
  if (body) headers['Content-Type'] = 'application/json';
  if (method === 'DELETE') headers.Authorization = 'Bearer ' + ((await sb.auth.getSession()).data.session?.access_token || '');
  const res = await fetch(CFG.functionsUrl + '/join' + query, { method, headers, body: body ? JSON.stringify(body) : undefined });
  let data = {};
  try { data = await res.json(); } catch (e) { /* réponse vide */ }
  return { status: res.status, ...data };
}

/* ---------- Compte : la « clé de connexion » ----------
   Pas d'e-mail ni de mot de passe à retenir : le serveur crée un identifiant
   aléatoire, gardé sur le téléphone. Le lien « #cle=… » l'ouvre ailleurs. */
const getKey = () => { const k = lsGet(LS.key); return k && k.l && k.p ? k : null; };
function parseKey(s) {
  const m = String(s || '').trim().match(/([a-z0-9]{8,40})\.([a-z0-9]{16,64})\s*$/i);
  return m ? { l: m[1].toLowerCase(), p: m[2].toLowerCase() } : null;
}
const keyLink = (k) => `${appUrl()}#cle=${k.l}.${k.p}`;
async function signInWithKey(k) {
  const r = await sb.auth.signInWithPassword({ email: k.l + EMAIL_DOMAIN, password: k.p });
  if (r.error) throw r.error;
  lsSet(LS.key, k);
  return r.data.session;
}

/* ---------- Données ---------- */
async function loadMe() {
  S.me = must(await sb.from('profiles').select('id, prenom, emoji, photo, tz, notif_posee, notif_sortie, notif_rappels, dnd').eq('id', S.uid).maybeSingle());
}
async function loadGroups() {
  S.groups = must(await sb.from('groups').select('id, name, invite_code, created_by').order('created_at'));
  if (!S.groups.some((g) => g.id === S.groupId)) S.groupId = S.groups.length ? S.groups[0].id : null;
  lsSet(LS.group, S.groupId);
}
async function loadMembers() {
  const gid = S.groupId;
  const rows = must(await sb.from('group_members').select('user_id, joined_at, profiles(prenom, emoji, photo)').eq('group_id', gid).order('joined_at'));
  if (gid !== S.groupId) return; // on a changé de bande entre-temps
  S.members = rows.filter((m) => m.profiles).map((m) => ({ id: m.user_id, n: m.profiles.prenom, e: m.profiles.emoji, photo: m.profiles.photo }));
}
async function loadSnapshot() {
  const gid = S.groupId;
  const snap = must(await sb.rpc('group_snapshot', { p_group: gid }));
  if (gid !== S.groupId || !snap) return;
  S.plans = (snap.plans || []).map(mapPlan);
  S.dispo = Object.fromEntries((snap.availability || []).map((a) => [a.user_id, Date.parse(a.until)]));
  if (snap.group) {
    const g = group();
    if (g) Object.assign(g, { name: snap.group.name, invite_code: snap.group.invite_code });
  }
}

let booting = false;
async function refreshAll() {
  try {
    await loadMe();
    if (!S.me) { await signOutLocal(); show('onboard'); toast('Ce compte n’existe plus : inscris-toi à nouveau'); return; }
    await loadGroups();
    if (S.groupId) await Promise.all([loadMembers(), loadSnapshot()]);
    else { S.members = []; S.plans = []; S.dispo = {}; }
    S.ready = true;
    S.offline = false;
    saveCache();
    if (['loading', 'offline', 'onboard'].includes(view.name)) show('home');
    else render();
    subscribeRealtime();
    syncTz();
    ensurePush().catch(() => {});
    await handleLaunch();
  } catch (e) {
    console.warn(e);
    S.offline = netErr(e);
    if (S.ready) { if (['loading', 'offline'].includes(view.name)) show('home'); else render(); }
    else show('offline');
    if (!S.offline) toast('Le serveur ne répond pas comme prévu. Réessaie dans un instant.');
  }
}
async function switchGroup(id) {
  if (!id || id === S.groupId) return;
  S.groupId = id;
  lsSet(LS.group, id);
  S.members = []; S.plans = []; S.dispo = {};
  render();
  try {
    await Promise.all([loadMembers(), loadSnapshot()]);
    saveCache();
    subscribeRealtime();
  } catch (e) { oops(e); }
  render();
}
function syncTz() {
  const tz = localTz();
  if (!S.me || S.me.tz === tz) return;
  S.me.tz = tz;
  sb.from('profiles').update({ tz }).eq('id', S.uid).then(() => {}, () => {});
}

/* En direct : à chaque changement dans la bande, on recharge (regroupé). */
let channel = null;
let dropped = false;
let pending = { snap: false, members: false };
let pendingTimer = null;
function subscribeRealtime() {
  if (channel) { sb.removeChannel(channel); channel = null; }
  const g = S.groupId;
  if (!g) return;
  const on = (table, what, filter) => ({ table, what, filter });
  const subs = [
    on('plans', 'snap', `group_id=eq.${g}`), on('availability', 'snap', `group_id=eq.${g}`),
    on('responses', 'snap'), on('plan_items', 'snap'), on('comments', 'snap'),
    on('group_members', 'members', `group_id=eq.${g}`), on('profiles', 'members'),
  ];
  channel = sb.channel('bande-' + g);
  for (const s of subs) {
    const opts = { event: '*', schema: 'public', table: s.table };
    if (s.filter) opts.filter = s.filter;
    channel.on('postgres_changes', opts, () => soon(s.what));
  }
  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') { if (dropped) { dropped = false; soon('all'); } }
    else if (['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED'].includes(status)) dropped = true;
  });
}
function soon(what) {
  if (what === 'all') pending = { snap: true, members: true };
  else pending[what] = true;
  clearTimeout(pendingTimer);
  pendingTimer = setTimeout(flush, 350);
}
async function flush() {
  const p = pending;
  pending = { snap: false, members: false };
  if (!S.uid || !S.groupId) return;
  const before = new Set(S.plans.map((x) => x.id));
  try {
    await Promise.all([p.members ? loadMembers() : null, p.snap ? loadSnapshot() : null]);
    S.offline = false;
    saveCache();
    if (p.snap) announceNewPlans(before);
  } catch (e) {
    if (netErr(e)) S.offline = true;
  }
  if (view.name !== 'onboard') render();
}
// Sans notifs push, l'app ouverte affiche quand même les nouveaux plans en bannière.
function announceNewPlans(before) {
  if (notifStatus() === 'granted' && S.pushOk) return; // le push s'en charge
  if (document.visibilityState !== 'visible' || !S.me || S.me.dnd) return;
  for (const p of S.plans) {
    if (before.has(p.id) || isMe(p.by) || p.cancelled || now() - p.createdAt > 5 * MIN) continue;
    if (!S.me[SETTING_COLS[p.type]]) continue;
    const by = person(p.by);
    showBanner({ title: `${by.e} ${by.n} propose : ${p.title}`, body: `${TYPES[p.type].e} ${fmtWhen(p.when)}${p.location ? ' · ' + p.location : ''}`, planId: p.id, rsvp: true });
  }
}

/* ---------- Notifications ---------- */
function notifStatus() {
  if (!('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) return isIOS && !isStandalone() ? 'ios-install' : 'unsupported';
  return Notification.permission; // default | granted | denied
}
function b64uToBytes(s) {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
async function vapidKey() {
  if (S.vapid) return S.vapid;
  const row = must(await sb.from('app_config').select('value').eq('key', 'vapid_public_key').maybeSingle());
  S.vapid = row ? row.value : null;
  return S.vapid;
}
// Abonne ce téléphone aux notifications push et le dit au serveur.
async function ensurePush({ test = false } = {}) {
  if (notifStatus() !== 'granted' || !S.uid) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    if (!reg.pushManager) return false;
    let key = await vapidKey();
    if (!key) { // tout premier abonnement du projet : le serveur crée ses clés
      await sb.rpc('send_test_push');
      for (let i = 0; i < 10 && !key; i++) { await sleep(1000); key = await vapidKey(); }
      if (!key) return false;
    }
    const wanted = b64uToBytes(key);
    let sub = await reg.pushManager.getSubscription();
    const current = sub && sub.options && sub.options.applicationServerKey ? new Uint8Array(sub.options.applicationServerKey) : null;
    if (sub && current && (current.length !== wanted.length || current.some((b, i) => b !== wanted[i]))) { await sub.unsubscribe(); sub = null; }
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted });
    const j = sub.toJSON();
    must(await sb.rpc('save_push_subscription', { p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth, p_ua: navigator.userAgent.slice(0, 300) }));
    S.pushOk = true;
    if (test) must(await sb.rpc('send_test_push'));
    return true;
  } catch (e) {
    console.warn('push', e);
    S.pushOk = false;
    return false;
  }
}
async function unsubscribePush() {
  try {
    const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
    const sub = reg && reg.pushManager ? await reg.pushManager.getSubscription() : null;
    if (sub) { await sb.rpc('delete_push_subscription', { p_endpoint: sub.endpoint }); await sub.unsubscribe(); }
  } catch (e) { /* tant pis */ }
}
async function enableNotifs() {
  if (notifStatus() !== 'default') return;
  let res = 'default';
  try { res = await Notification.requestPermission(); } catch (e) { /* refus silencieux */ }
  if (res === 'granted') {
    toast('🔔 Un instant…');
    const ok = await ensurePush({ test: true });
    toast(ok ? '🔔 Notifs activées : une notif de test arrive' : 'Notifs autorisées, mais ce navigateur ne reçoit pas le push. Essaie depuis l’app installée sur ton téléphone.');
  } else if (res === 'denied') {
    toast('Notifs refusées : tu pourras les réactiver dans les réglages du navigateur');
  }
  render();
}

let bannerTimer;
let pendingBanner = null;
let bannerPlan = null;
function showBanner(n) {
  if (document.visibilityState === 'hidden') { pendingBanner = n; return; }
  bannerPlan = n.planId || null;
  const el = $('#notif');
  el.innerHTML = `
    <div class="nhead" ${n.planId ? `data-act="nopen" data-id="${esc(n.planId)}"` : ''}>
      <img class="appicon" src="icons/icon-192.png" alt="">
      <div class="ntext">
        <div class="ntop"><span>CE SOIR ?</span><span>maintenant</span></div>
        <div class="ntitle">${esc(n.title)}</div>
        <div class="nbody">${esc(n.body)}</div>
      </div>
    </div>
    ${n.rsvp && n.planId ? `<div class="nactions">${Object.entries(STATUS).map(([k, s]) => `<button data-act="nrsvp" data-s="${k}" data-id="${esc(n.planId)}">${s.e} ${s.l}</button>`).join('')}</div>` : ''}`;
  el.classList.add('show');
  vibrate([40, 30, 40]);
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(hideBanner, n.rsvp ? 9000 : 5500);
}
function hideBanner() { $('#notif').classList.remove('show'); }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  if (pendingBanner) { showBanner(pendingBanner); pendingBanner = null; }
  if (S.uid && S.ready) soon('snap');
});

/* ---------- Actions ---------- */
function stateToast(r, s) {
  if (r && r.state === 'attente') toast(`⏳ C’est complet : tu es n°${r.rank} sur la liste d’attente`);
  else if (s === 'oui') toast('🙌 Trop bien, l’orga est au courant');
  else if (s === 'peut_etre') toast('🤔 Noté, tu hésites');
  else toast('😴 Noté, une prochaine fois');
}
async function answer(id, s, { quiet = false } = {}) {
  const p = plan(id);
  if (!p || !S.uid) return null;
  if (p.cancelled) { toast('Ce plan a été annulé'); return null; }
  const prev = p.responses[S.uid];
  if (!prev || prev.s !== s) p.responses[S.uid] = { s, t: now() }; // affiché tout de suite
  markSeen(id);
  if (!quiet && bannerPlan === id) hideBanner(); // déjà répondu : la bannière ne sert plus
  render();
  try {
    const r = must(await sb.rpc('answer_plan', { p_plan: id, p_status: s }));
    if (!quiet) stateToast(r, s);
    soon('snap');
    return r || { state: s };
  } catch (e) {
    if (prev) p.responses[S.uid] = prev; else delete p.responses[S.uid];
    render();
    oops(e, 'Ta réponse n’est pas passée. Réessaie.');
    return null;
  }
}
async function claimItem(itemId, take) {
  const p = plan(view.planId);
  const it = p && p.items.find((i) => i.id === itemId);
  if (!it) return;
  const prev = it.by;
  it.by = take ? S.uid : null;
  render();
  try {
    const rows = must(await sb.from('plan_items').update({ claimed_by: take ? S.uid : null }).eq('id', itemId).select('id'));
    if (!rows.length) toast('Trop tard : quelqu’un s’en charge déjà');
    else if (take) toast(`👍 Tu ramènes ${it.label}`);
  } catch (e) { it.by = prev; render(); oops(e); }
  soon('snap');
}
async function addItem(p, label) {
  try {
    const r = await sb.from('plan_items').insert({ plan_id: p.id, label, created_by: S.uid });
    if (r.error && r.error.code === '23505') { toast('C’est déjà dans la liste'); return; }
    must(r);
    toast('🧺 Ajouté à la liste');
    soon('snap');
  } catch (e) { oops(e); }
}
async function sendComment(p, body) {
  const tmp = { id: 'tmp' + now(), by: S.uid, body, sys: false, t: now() };
  p.comments.push(tmp);
  render();
  try {
    must(await sb.from('comments').insert({ plan_id: p.id, user_id: S.uid, body, kind: 'msg' }));
  } catch (e) { p.comments = p.comments.filter((c) => c !== tmp); render(); oops(e, 'Message non envoyé. Réessaie.'); }
  soon('snap');
}
async function toggleDispo() {
  const mine = (S.dispo[S.uid] || 0) > now();
  const until = mine ? null : endOfNight();
  const prev = S.dispo[S.uid];
  if (until) S.dispo[S.uid] = until; else delete S.dispo[S.uid];
  render();
  try {
    must(await sb.rpc('set_dispo', { p_group: S.groupId, p_until: until ? new Date(until).toISOString() : null }));
    toast(until ? '🙋 Tes potes voient que tu es dispo ce soir' : 'Tu n’apparais plus comme dispo');
  } catch (e) {
    if (prev) S.dispo[S.uid] = prev; else delete S.dispo[S.uid];
    render();
    oops(e);
  }
}
async function saveProfile(patch, okMsg) {
  const prev = { ...S.me };
  Object.assign(S.me, patch);
  render();
  try {
    must(await sb.from('profiles').update(patch).eq('id', S.uid));
    saveCache();
    if (okMsg) toast(okMsg);
  } catch (e) { S.me = prev; render(); oops(e); }
}
async function joinBand(raw) {
  const code = String(raw || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!/^[A-Z0-9]{4,8}$/.test(code)) { toast('Entre le code de la bande (6 lettres et chiffres)'); return false; }
  const known = S.groups.find((g) => g.invite_code === code);
  if (known) { await switchGroup(known.id); show('home'); toast(`Tu es déjà dans « ${known.name} »`); return true; }
  try {
    const g = must(await sb.rpc('join_group', { p_code: code }));
    if (!g) { toast('Aucune bande avec ce code'); return false; }
    await loadGroups();
    await switchGroup(g.id);
    show('home');
    toast(`Bienvenue dans « ${g.name} » 🎉`);
    return true;
  } catch (e) { oops(e, /trop/i.test(e.message || '') ? 'Trop de codes faux : réessaie dans une heure' : undefined); return false; }
}
async function createBand(raw) {
  const name = String(raw || '').trim().replace(/\s+/g, ' ');
  if (!name) { toast('Donne un nom à ta bande'); return false; }
  try {
    const g = must(await sb.rpc('create_group', { p_name: name }));
    await loadGroups();
    await switchGroup(g.id);
    show('home');
    toast(`🎉 « ${g.name} » est créée : invite tes potes !`);
    return true;
  } catch (e) { oops(e, /trop/i.test(e.message || '') ? 'Trop de bandes créées aujourd’hui : réessaie demain' : undefined); return false; }
}
async function leaveBand() {
  const g = group();
  if (!g) return;
  try {
    must(await sb.from('group_members').delete().eq('group_id', g.id).eq('user_id', S.uid));
    S.members = []; S.plans = []; S.dispo = {};
    await loadGroups();
    if (S.groupId) await Promise.all([loadMembers(), loadSnapshot()]);
    saveCache();
    subscribeRealtime();
    show('home');
    toast(`Tu as quitté « ${g.name} »`);
  } catch (e) { oops(e); }
}
let signingOut = false;
async function signOutLocal() {
  signingOut = true;
  try { await sb.auth.signOut({ scope: 'local' }); } catch (e) { /* déjà déconnecté */ }
  signingOut = false;
  resetLocal();
}
async function logout() {
  await unsubscribePush();
  await signOutLocal();
  show('onboard');
  toast('Déconnecté de ce téléphone');
}
async function deleteAccount() {
  try {
    await unsubscribePush();
    const r = await callJoin('DELETE');
    if (!r.ok) throw new Error(r.error || 'suppression');
    await signOutLocal();
    show('onboard');
    toast('Compte supprimé. À bientôt 👋');
  } catch (e) { oops(e, 'La suppression n’a pas marché. Réessaie.'); }
}
async function shareInvite() {
  const g = group();
  if (!g) return;
  const text = `Rejoins « ${g.name} » sur Ce soir ? 🌙 On y organise nos soirées : une notif quand quelqu’un propose un plan, et tu réponds en un tap.`;
  const url = inviteLink(g);
  if (navigator.share) {
    try { await navigator.share({ title: 'Ce soir ?', text, url }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  copyText(`${text}\n${url}`, '📋 Invitation copiée : colle-la dans WhatsApp');
}

/* Agenda */
const icsDate = (ms) => new Date(ms).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const icsText = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
function icsFor(p) {
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ce soir//FR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${p.id}@cesoir`,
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

/* Partage d'un plan */
const planLink = (p) => { const g = group(); return `${appUrl()}?${g ? 'g=' + g.invite_code + '&' : ''}plan=${p.id}`; };
const planShareText = (p) => `${TYPES[p.type].e} ${p.title}\n🕗 ${fmtWhen(p.when)}${p.location ? '\n📍 ' + p.location : ''}\nTu viens ? Réponds sur Ce soir ?`;
async function sharePlan(p) {
  if (navigator.share) {
    try { await navigator.share({ title: p.title, text: planShareText(p), url: planLink(p) }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  view.shareOpen = !view.shareOpen;
  view.calOpen = false;
  render();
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
let view = { name: 'loading', planId: null, confirm: null, calOpen: false, shareOpen: false, keyQr: false, editProfile: false };
function show(name, planId = null) {
  view = { name, planId, confirm: null, calOpen: false, shareOpen: false, keyQr: false, editProfile: false };
  if (planId) markSeen(planId);
  render(true);
}

// Inscription
const demoMe = (lsGet(LS.demo) || {}).me || {};
const ob = { mode: 'join', prenom: demoMe.prenom || '', emoji: demoMe.emoji || '😎', photo: demoMe.photo || null, code: '', band: '', keyText: '', invite: null, err: '', errField: null, busy: false };

function emojiPicker(current, photo, photoId) {
  return `<div class="emojis">
    <label class="photo-pick ${photo ? 'on' : ''}" title="Choisir une photo">
      <input type="file" id="${photoId}" accept="image/*" hidden>${photo ? `<img src="${esc(photo)}" alt="Ta photo">` : '📷'}
    </label>
    ${EMOJIS.map((e) => `<button type="button" data-act="emoji" data-e="${e}" class="${!photo && e === current ? 'on' : ''}" aria-label="Avatar ${e}">${e}</button>`).join('')}
  </div>`;
}
function renderOnboard() {
  if (ob.mode === 'key') return renderKeyLogin();
  const inv = ob.invite;
  const create = ob.mode === 'create';
  const cta = ob.busy ? 'Un instant…' : create ? 'Créer ma bande 🎉' : inv ? `Rejoindre « ${esc(inv.name)} »` : 'Rejoindre la bande';
  return `<div class="screen onboard no-fab">
    <div class="hero-ob">
      <div class="brand">Ce soir<span> ?</span></div>
      <h1>Qui passe <em>chez moi</em> ? Qui <i>sort</i> ?</h1>
      <p>Propose un plan en 10 secondes : tes potes reçoivent une notif et répondent en un tap. Fini les messages noyés dans WhatsApp.</p>
    </div>
    ${inv && !create ? `<div class="invite-box">💌 Tu es invité·e dans <b>« ${esc(inv.name)} »</b><small>${inv.members ? plural(inv.members, 'pote y est déjà', 'potes y sont déjà') : 'Sois le premier !'}</small></div>`
      : `<div class="types">
      <button class="type-btn posee ${!create ? 'on' : ''}" data-act="ob-mode" data-m="join" aria-pressed="${!create}"><span class="e">💌</span><b>J’ai un code</b><small>Un pote m’a invité</small></button>
      <button class="type-btn sortie ${create ? 'on' : ''}" data-act="ob-mode" data-m="create" aria-pressed="${create}"><span class="e">✨</span><b>Je crée ma bande</b><small>Et j’invite mes potes</small></button>
    </div>`}
    <div class="field"><label class="label" for="ob-name">Ton prénom</label>
      <input type="text" id="ob-name" maxlength="30" placeholder="Ex. Sam" autocomplete="given-name" enterkeyhint="go" value="${esc(ob.prenom)}"></div>
    <div class="field"><span class="label">Ta tête</span>${emojiPicker(ob.emoji, ob.photo, 'ob-photo')}</div>
    ${create ? `<div class="field"><label class="label" for="ob-band">Nom de ta bande</label>
      <input type="text" id="ob-band" maxlength="40" placeholder="Ex. Les copains du lycée" autocomplete="off" enterkeyhint="go" value="${esc(ob.band)}"></div>`
      : inv ? '' : `<div class="field"><label class="label" for="ob-code">Code d’invitation</label>
      <input type="text" id="ob-code" maxlength="8" placeholder="Ex. K7P2QX" autocapitalize="characters" autocomplete="off" spellcheck="false" enterkeyhint="go" style="text-transform:uppercase;letter-spacing:.15em" value="${esc(ob.code)}">
      <span class="hint">Le code (6 lettres et chiffres) est dans le lien d’invitation que t’a envoyé ton pote.</span></div>`}
    <p class="err" id="ob-err" ${ob.err ? '' : 'hidden'}>${esc(ob.err)}</p>
    <button class="btn primary" data-act="ob-go" ${ob.busy ? 'disabled' : ''}>${cta}</button>
    <div class="ob-links">
      <button class="link" data-act="ob-mode" data-m="key">J’ai déjà un compte sur un autre appareil</button>
      ${inv && !create ? '<button class="link" data-act="ob-mode" data-m="create">Créer plutôt ma propre bande</button>' : ''}
      <a class="link" href="demo/">Voir la démo d’abord</a>
    </div>
  </div>`;
}
function renderKeyLogin() {
  return `<div class="screen onboard no-fab">
    <button class="back" data-act="ob-mode" data-m="join">← Retour</button>
    <div class="hero-ob">
      <h1>Retrouver <em>mon compte</em></h1>
      <p>Sur ton autre appareil : Réglages → « Ta clé de connexion » → « M’envoyer le lien ». Ouvre ce lien ici, ou colle-le ci-dessous.</p>
    </div>
    <div class="field"><label class="label" for="ob-key">Ton lien ou ta clé</label>
      <input type="text" id="ob-key" placeholder="https://…#cle=…" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" value="${esc(ob.keyText)}"></div>
    <p class="err" id="ob-err" ${ob.err ? '' : 'hidden'}>${esc(ob.err)}</p>
    <button class="btn primary" data-act="ob-key" ${ob.busy ? 'disabled' : ''}>${ob.busy ? 'Un instant…' : 'Me connecter'}</button>
  </div>`;
}
function syncOb() {
  const g = (id) => { const el = document.getElementById(id); return el ? el.value : null; };
  for (const [field, id] of [['prenom', 'ob-name'], ['code', 'ob-code'], ['band', 'ob-band'], ['keyText', 'ob-key']]) {
    const v = g(id);
    if (v !== null) ob[field] = v;
  }
}
function rerenderOnboard(focusId) {
  syncOb();
  render();
  const el = document.getElementById(focusId || ob.errField || '');
  if (el) el.focus({ preventScroll: false });
}
function obFail(msg, field) {
  ob.err = msg;
  ob.errField = field || null;
  ob.busy = false;
  render();
  const el = field && document.getElementById(field);
  if (el) el.focus();
}
async function submitOnboard() {
  syncOb();
  if (ob.busy) return;
  const create = ob.mode === 'create';
  const prenom = ob.prenom.trim().replace(/\s+/g, ' ');
  const code = (ob.invite && !create ? ob.invite.code : ob.code).trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!prenom) return obFail('Mets ton prénom pour que tes potes te reconnaissent.', 'ob-name');
  if (create && !ob.band.trim()) return obFail('Donne un nom à ta bande (tu inviteras tes potes juste après).', 'ob-band');
  if (!create && !/^[A-Z0-9]{4,8}$/.test(code)) return obFail('Entre le code d’invitation (6 lettres et chiffres).', 'ob-code');
  ob.busy = true;
  ob.err = '';
  render();
  try {
    const r = await callJoin('POST', { prenom, emoji: ob.emoji, photo: ob.photo, tz: localTz(), ...(create ? { groupName: ob.band.trim() } : { code }) });
    if (!r.ok) {
      const msg = {
        code: 'Ce code ne correspond à aucune bande. Vérifie-le avec le pote qui t’a invité.',
        pris: `Il y a déjà un·e « ${prenom} » dans « ${r.name || 'la bande'} ». Si c’est toi sur un autre téléphone, utilise ta clé de connexion. Sinon, ajoute l’initiale de ton nom (ex. ${prenom} B.).`,
        rate: 'Beaucoup d’inscriptions depuis ce réseau : réessaie dans un moment.',
        prenom: 'Mets ton prénom pour que tes potes te reconnaissent.',
        groupe: 'Donne un nom à ta bande.',
      }[r.error] || 'Le serveur n’a pas répondu comme prévu. Réessaie dans un instant.';
      return obFail(msg, r.error === 'code' ? (ob.invite ? null : 'ob-code') : r.error === 'pris' ? 'ob-name' : null);
    }
    const key = { l: r.email.split('@')[0], p: r.password };
    lsSet(LS.key, key); // gardée tout de suite : le compte existe
    const session = await signInWithKey(key);
    S.uid = session.user.id;
    S.groupId = r.group.id;
    lsSet(LS.group, r.group.id);
    ob.busy = false;
    view.name = 'loading';
    render(true);
    await refreshAll();
    toast(create ? `🎉 « ${r.group.name} » est créée : invite tes potes !` : `Bienvenue dans « ${r.group.name} » 🎉`);
  } catch (e) {
    console.warn(e);
    obFail(netErr(e) ? 'Pas de connexion internet : réessaie quand tu es connecté.' : 'Oups, ça n’a pas marché. Réessaie.');
  }
}
async function submitKey() {
  syncOb();
  if (ob.busy) return;
  const k = parseKey(ob.keyText);
  if (!k) return obFail('Ce n’est pas une clé valide : colle le lien complet reçu depuis ton autre appareil.', 'ob-key');
  ob.busy = true;
  ob.err = '';
  render();
  try {
    const session = await signInWithKey(k);
    S.uid = session.user.id;
    ob.busy = false;
    view.name = 'loading';
    render(true);
    await refreshAll();
    toast(`🔑 Re-bonjour ${S.me ? S.me.prenom : ''} !`);
  } catch (e) {
    obFail(netErr(e) ? 'Pas de connexion internet : réessaie quand tu es connecté.' : 'Cette clé ne correspond à aucun compte.', 'ob-key');
  }
}
async function peekInvite(code) {
  try {
    const r = await callJoin('GET', null, '?code=' + encodeURIComponent(code));
    if (r.ok) { ob.invite = { code, name: r.name, members: r.members }; ob.mode = 'join'; }
    else { ob.code = code; ob.err = r.error === 'code' ? 'Ce lien d’invitation ne marche plus : demande un nouveau lien à ton pote.' : ''; }
  } catch (e) { ob.code = code; }
  if (view.name === 'onboard') rerenderOnboard();
}

// Accueil
function dispoStrip() {
  const mine = (S.dispo[S.uid] || 0) > now();
  const others = Object.entries(S.dispo).filter(([id, t]) => id !== S.uid && t > now()).map(([id]) => id);
  const names = others.map((id) => person(id).n);
  const list = names.length > 3 ? `${names.slice(0, 3).join(', ')} et ${names.length - 3} autres` : names.join(' et ');
  let sub;
  if (mine) sub = (others.length ? `${list} aussi. ` : '') + `Tes potes te voient jusqu’à ${fmtHour(S.dispo[S.uid])}.`;
  else sub = others.length ? `${list} ${others.length > 1 ? 'sont' : 'est'} dispo ce soir` : 'Montre à la bande que tu es partant·e';
  return `<button class="dispo ${mine ? 'on' : ''}" data-act="dispo" aria-pressed="${mine}">
    <span class="dispo-emoji">🙋</span>
    <span class="dispo-text"><b>${mine ? 'Tu es dispo ce soir' : 'Dispo ce soir ?'}</b><small>${esc(sub)}</small></span>
    ${others.length ? `<span class="avatars">${others.slice(0, 4).map((id) => av(id)).join('')}</span>` : ''}
    <span class="switch" data-on="${mine}" aria-hidden="true"></span>
  </button>`;
}
function aloneCard(g) {
  return `<section class="welcome" aria-label="Inviter tes potes">
    <h2>🎉 « ${esc(g.name)} » est prête !</h2>
    <p class="wtext">Envoie le lien à tes potes : ils rejoignent la bande en 10 secondes, sans mot de passe ni appli à télécharger.</p>
    <div class="actions"><button class="btn sm" data-act="invite">📤 Inviter mes potes</button><button class="btn sm" data-act="copy-invite">🔗 Copier le lien</button></div>
    <span class="hint">Ou donne-leur le code : <b class="code-inline">${esc(g.invite_code)}</b></span>
  </section>`;
}
function setupCard() {
  if (lsGet(LS.tip)) return '';
  const ns = notifStatus();
  const inst = installState();
  const notifBtn = ns === 'default' ? '<button class="btn sm" data-act="notif-enable">🔔 Activer les notifs</button>' : '';
  const installBtn = inst === 'prompt' ? '<button class="btn sm" data-act="install">📲 Installer l’app</button>' : '';
  const ios = ns === 'ios-install';
  if (!notifBtn && !installBtn && !ios) return '';
  const text = ns === 'default' ? 'Active les notifs : tu sauras dès qu’un pote propose un plan, et tu pourras répondre sans ouvrir l’app.'
    : ios ? 'Sur iPhone, les notifs marchent une fois l’app installée sur l’écran d’accueil.'
      : 'Installe l’app : elle s’ouvre en un tap depuis ton écran d’accueil, comme une vraie app.';
  return `<section class="welcome" aria-label="Pour bien démarrer">
    <h2>${ns === 'default' || ios ? '🔔 Ne rate aucune invitation' : '📲 Garde l’app sous la main'}</h2>
    <button class="close" data-act="tip-close" aria-label="Fermer">✕</button>
    <p class="wtext">${text}</p>
    ${notifBtn || installBtn ? `<div class="actions">${notifBtn}${installBtn}</div>` : ''}
    ${ios ? '<span class="hint">Dans Safari : touche Partager, puis « Sur l’écran d’accueil ». Ouvre ensuite Ce soir ? depuis l’icône et active les notifs.</span>' : ''}
  </section>`;
}
function inviteCard() {
  const i = S.invite;
  if (!i) return '';
  return `<section class="welcome" aria-label="Invitation">
    <h2>💌 Invitation : « ${esc(i.name)} »</h2>
    <button class="close" data-act="invite-no" aria-label="Ignorer">✕</button>
    <p class="wtext">${i.members ? plural(i.members, 'pote y est', 'potes y sont') + '. ' : ''}Rejoins la bande pour voir ses plans.</p>
    <div class="actions"><button class="btn sm" data-act="invite-yes">Rejoindre la bande</button></div>
  </section>`;
}
function planCard(p) {
  const t = TYPES[p.type];
  const ro = roster(p);
  const mine = myState(p);
  const own = isMe(p.by);
  const rel = p.cancelled ? '' : relative(p.when);
  const left = p.max ? p.max - ro.confirmed.length : null;
  const places = p.max && !p.cancelled ? (ro.full ? ' · complet' : ` · ${plural(left, 'place restante', 'places restantes')}`) : '';
  const freeItems = p.items.filter((i) => !i.by).length;
  const count = ro.confirmed.length ? plural(ro.confirmed.length, 'vient', 'viennent') : 'Personne encore';
  let status = '';
  if (p.cancelled) status = '<span class="status cancelled">❌ Annulé</span>';
  else if (own) status = '<span class="status own">Ton plan</span>';
  else if (mine && mine.s === 'attente') status = `<span class="status attente">⏳ Attente n°${mine.rank}</span>`;
  else if (mine) status = `<span class="status ${mine.s}">${STATUS[mine.s].e} ${STATUS[mine.s].l}</span>`;
  const quick = !p.cancelled && !own && !mine
    ? `<div class="quick">${Object.entries(STATUS).map(([k, s]) => {
      const full = k === 'oui' && ro.full;
      return `<button data-act="quick" data-s="${k}" data-id="${p.id}" class="q-${k} ${full ? 'full' : ''}">${full ? '⏳ Liste d’attente' : `${s.e} ${s.l}`}</button>`;
    }).join('')}</div>`
    : '';
  return `<article class="card ${p.type} ${p.cancelled ? 'cancelled' : ''}">
    <a class="card-main" href="?plan=${p.id}" data-act="open" data-id="${p.id}">
      <div class="row"><span class="chip">${t.e} ${t.l}</span>${status || (!seen.has(p.id) ? '<span class="new-dot" aria-label="Nouveau"></span>' : '')}</div>
      <h3>${esc(p.title)}</h3>
      <div class="meta"><span>🕗 ${fmtWhen(p.when)}${rel ? ` <span class="rel">· ${rel}</span>` : ''}</span>${p.location ? `<span>📍 ${esc(p.location)}</span>` : ''}</div>
      <div class="row people-row">
        <span class="avatars">${ro.confirmed.slice(0, 5).map((id) => av(id)).join('')}</span>
        <span class="muted small">${p.cancelled ? `Annulé par ${who(p.by)}` : count + places}</span>
        ${freeItems && !p.cancelled ? `<span class="mini">🧺 ${freeItems} à ramener</span>` : ''}
      </div>
    </a>
    ${quick}
  </article>`;
}
function bandForms() {
  return `<form class="composer" data-form="join-band"><input type="text" id="band-code" maxlength="8" placeholder="Code d’une bande" autocapitalize="characters" autocomplete="off" spellcheck="false" style="text-transform:uppercase" aria-label="Code d’invitation"><button class="btn" type="submit">Rejoindre</button></form>
    <form class="composer" data-form="new-band"><input type="text" id="band-name" maxlength="40" placeholder="Nom d’une nouvelle bande" autocomplete="off" aria-label="Nom de la nouvelle bande"><button class="btn" type="submit">Créer</button></form>`;
}
function topBar(g) {
  return `<header class="top">
      <div class="top-left"><div class="brand">Ce soir<span> ?</span></div>
        <div class="pills">${g ? `<button class="group-pill" data-act="bands">👥 ${esc(g.name)} · ${plural(S.members.length || 1, 'pote', 'potes')}${S.groups.length > 1 ? ' ▾' : ''}</button>` : ''}${S.offline ? '<span class="group-pill offline">📡 Hors ligne</span>' : ''}</div></div>
      <button class="icon-btn" data-act="settings" aria-label="Réglages">⚙️</button>
    </header>`;
}
function renderHome() {
  const g = group();
  if (!g) {
    return `<div class="screen no-fab">
      ${topBar(null)}
      ${inviteCard()}
      <div class="empty"><b>Tu n’es dans aucune bande</b><span>Rejoins celle de tes potes avec leur code, ou crée la tienne.</span></div>
      ${bandForms()}
    </div>`;
  }
  const list = upcoming();
  const sections = [
    ['Aujourd’hui', list.filter((p) => p.when < dayStart(1))],
    ['Demain', list.filter((p) => p.when >= dayStart(1) && p.when < dayStart(2))],
    ['Plus tard', list.filter((p) => p.when >= dayStart(2))],
  ];
  const waiting = list.filter((p) => !p.cancelled && !isMe(p.by) && !p.responses[S.uid]).length;
  return `<div class="screen">
    ${topBar(g)}
    ${inviteCard()}
    ${dispoStrip()}
    ${S.members.length <= 1 && S.ready ? aloneCard(g) : ''}
    ${setupCard()}
    ${waiting ? `<p class="pending">👋 ${plural(waiting, 'plan attend', 'plans attendent')} ta réponse</p>` : ''}
    ${!list.length ? '<div class="empty"><b>Calme plat pour l’instant</b><span>Lance un plan : tes potes recevront une notif.</span></div>' : ''}
    ${sections.filter(([, ps]) => ps.length).map(([label, ps]) => `<div class="section-title"><span class="label">${label}</span></div>${ps.map(planCard).join('')}`).join('')}
  </div>
  <button class="fab" data-act="new">+ Proposer un plan</button>`;
}

// Détail d'un plan
function renderPlan() {
  const p = plan(view.planId);
  if (!p) { view = { ...view, name: 'home', planId: null }; return renderHome(); }
  const t = TYPES[p.type];
  const own = isMe(p.by);
  const ro = roster(p);
  const mine = myState(p);
  const rel = p.cancelled ? '' : relative(p.when);
  const maps = p.location ? (/^https?:\/\//i.test(p.location) ? p.location : 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(p.location)) : '';
  const confirmedMe = ro.confirmed.includes(S.uid);
  const silent = S.members.filter((m) => !p.responses[m.id]).length;
  const open = !p.cancelled;

  const rsvp = own || !open ? '' : `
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

  const row = (id, tag, cls = '') => `<div class="person">${av(id, 'md')}<span class="pname">${who(id)}${id === p.by ? ' <span class="muted">· organise</span>' : ''}</span><span class="st ${cls}">${tag}</span></div>`;
  const people = [
    ...ro.confirmed.map((id) => row(id, '🙌 Vient')),
    ...ro.waitlist.map((id, i) => row(id, `⏳ Attente n°${i + 1}`, 'wait')),
    ...ro.maybe.map((id) => row(id, '🤔 Peut-être')),
    ...ro.no.map((id) => row(id, '😴 Pas dispo')),
  ].join('');

  const done = p.items.filter((i) => i.by).length;
  const items = !open && !p.items.length ? '' : `
    <div class="section-title"><span class="label">🧺 Qui ramène quoi${p.items.length ? ` · ${done}/${p.items.length}` : ''}</span></div>
    ${p.items.length ? `<ul class="items">${p.items.map((it) => {
      let right;
      if (!it.by) right = open ? `<button class="btn sm" data-act="claim" data-id="${it.id}">Je m’en charge</button>` : '<span class="muted small">Personne</span>';
      else if (isMe(it.by) && open) right = `<button class="btn sm on" data-act="unclaim" data-id="${it.id}" aria-label="Ne plus ramener ${esc(it.label)}">C’est toi ✓</button>`;
      else right = `<span class="who">${av(it.by, 'xs')}${who(it.by)}</span>`;
      return `<li class="item ${it.by ? 'done' : ''}"><span class="item-label">${esc(it.label)}</span>${right}</li>`;
    }).join('')}</ul>` : '<span class="muted small">Rien de prévu. Ajoute ce qui manque, chacun choisit ce qu’il ramène.</span>'}
    ${open ? '<form class="composer" data-form="item"><input type="text" id="item-input" maxlength="40" placeholder="Ajouter un truc à ramener…" autocomplete="off" aria-label="Ajouter un truc à ramener"><button class="btn" type="submit">Ajouter</button></form>' : ''}`;

  const tools = !open ? '' : `
    <div class="tools">
      <button class="tool ${view.calOpen ? 'on' : ''}" data-act="cal" aria-expanded="${view.calOpen}">📅 Agenda</button>
      <button class="tool" data-act="share">📤 Partager</button>
    </div>
    ${view.calOpen ? `<div class="subtools"><a class="tool" href="${esc(googleCalUrl(p))}" target="_blank" rel="noopener">Google Agenda</a><button class="tool" data-act="ics">iPhone, Outlook (.ics)</button></div>` : ''}
    ${view.shareOpen ? `<div class="subtools"><a class="tool" href="https://wa.me/?text=${encodeURIComponent(planShareText(p) + '\n' + planLink(p))}" target="_blank" rel="noopener">WhatsApp</a><button class="tool" data-act="copy-plan">Copier le texte</button></div>` : ''}`;

  const comments = p.comments.map((c) => c.sys
    ? `<div class="sys">${esc(c.body)} · ${ago(c.t)}</div>`
    : `<div class="comment ${isMe(c.by) ? 'mine' : ''}">${av(c.by)}<div class="bubble"><b>${who(c.by)} · ${ago(c.t)}</b>${esc(c.body)}</div></div>`).join('');

  const ownerActions = !own || !open ? '' : view.confirm === 'cancel'
    ? '<div class="confirm-row"><span>Annuler le plan pour tout le monde ?</span><button class="btn sm" data-act="cancel-yes" style="color:var(--neon)">Oui, annuler</button><button class="btn sm" data-act="cancel-no">Non</button></div>'
    : '<div class="owner-actions"><button class="btn" data-act="edit">✏️ Modifier</button><button class="danger" data-act="cancel-ask">Annuler le plan</button></div>';

  return `<div class="screen no-fab tc-${p.type}">
    <div class="detail-head"><button class="back" data-act="back">← Retour</button></div>
    <div class="hero">
      <span class="chip" style="align-self:flex-start">${t.e} ${t.l}</span>
      <h2>${esc(p.title)}</h2>
      <div class="row start">${av(p.by)}<span class="muted small">Proposé par ${own ? 'toi' : who(p.by)} · ${ago(p.createdAt)}</span></div>
    </div>
    ${p.cancelled ? `<p class="cancel-note">❌ ${own ? 'Tu as annulé' : who(p.by) + ' a annulé'} ce plan.</p>` : ''}
    <div class="info">
      <div><span>🕗</span><span>${fmtWhen(p.when)}${rel ? ` <span class="rel">· ${rel}</span>` : ''}</span></div>
      ${p.location ? `<div><span>📍</span><a href="${esc(maps)}" target="_blank" rel="noopener">${esc(p.location)}</a></div>` : ''}
      ${p.max ? `<div><span>🪑</span><span>${ro.confirmed.length}/${p.max} places${ro.full ? ' · complet' : ''}${ro.waitlist.length ? ` · ${ro.waitlist.length} en attente` : ''}</span></div>` : ''}
      ${open && confirmedMe && S.me && S.me.notif_rappels && p.when - HOUR > now() ? `<div><span>⏰</span><span>Rappel 1 h avant (${fmtHour(p.when - HOUR)})</span></div>` : ''}
    </div>
    ${p.note ? `<div class="note">${esc(p.note)}</div>` : ''}
    ${rsvp}
    <div class="section-title"><span class="label">Qui vient · ${ro.confirmed.length}${p.max ? '/' + p.max : ''}</span>${open && silent > 0 ? `<span class="muted small">${plural(silent, 'n’a pas répondu', 'n’ont pas répondu')}</span>` : ''}</div>
    <div class="people">${people || '<span class="muted small">Personne n’a encore répondu.</span>'}</div>
    ${items}
    ${tools}
    <div class="section-title"><span class="label">Discussion · ${p.comments.filter((c) => !c.sys).length}</span></div>
    <div class="comments">${comments || '<span class="muted small">Une question, un truc à dire ? C’est ici.</span>'}</div>
    ${open ? '<form class="composer" data-form="comment"><input type="text" id="comment-input" maxlength="500" placeholder="J’arrive vers 21h…" autocomplete="off" aria-label="Écrire un message"><button class="btn" type="submit">Envoyer</button></form>' : ''}
    ${ownerActions}
  </div>`;
}

// Réglages
function renderSettings() {
  const me = S.me || {};
  const g = group();
  const sw = (key, title, sub) => `<div class="setting"><div><b>${title}</b><small>${sub}</small></div><button class="switch" role="switch" aria-checked="${!!me[SETTING_COLS[key]]}" data-act="toggle" data-key="${key}" aria-label="${title}"></button></div>`;
  const ns = notifStatus();
  const permText = {
    granted: S.pushOk === false ? ['denied', 'Autorisées, mais ce navigateur ne reçoit pas le push'] : ['granted', 'Activées sur cet appareil'],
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
    none: '<div class="setting"><div><b>📲 Installer l’app</b><small>Ouvre ce lien sur ton téléphone (Chrome ou Safari) pour l’ajouter à l’écran d’accueil.</small></div></div>',
  }[inst];
  const confirmRow = (text, yes, yesLabel) => `<div class="confirm-row"><span>${text}</span><button class="btn sm" data-act="${yes}" style="color:var(--neon)">${yesLabel}</button><button class="btn sm" data-act="confirm-no">Non</button></div>`;
  const key = getKey();
  return `<div class="screen no-fab">
    <button class="back" data-act="back">← Retour</button>
    <h2 style="font-size:28px;font-weight:800">Réglages</h2>
    <div class="setting">
      <div class="profile">${av(S.uid, 'lg')}<div><b>${esc(me.prenom)}</b><small>${g ? `Membre de « ${esc(g.name)} »` : 'Sans bande pour l’instant'}</small></div></div>
      <div class="profile-actions"><button class="btn sm" data-act="profile-edit">${view.editProfile ? 'Fermer' : '✏️ Modifier'}</button></div>
    </div>
    ${view.editProfile ? `<div class="setting col">
      <form class="composer" data-form="profile-name"><input type="text" id="set-name" maxlength="30" value="${esc(me.prenom)}" aria-label="Ton prénom" autocomplete="given-name"><button class="btn" type="submit">OK</button></form>
      ${emojiPicker(me.emoji, me.photo, 'set-photo')}
      ${me.photo ? '<button class="btn sm" data-act="photo-remove">Retirer la photo</button>' : ''}
    </div>` : ''}

    <span class="label">Notifications</span>
    <div class="setting"><div><b>🔔 Sur ce téléphone</b><span class="perm ${permText[0]}">${permText[1]}</span></div>${ns === 'default' ? '<button class="btn sm" data-act="notif-enable">Activer</button>' : ns === 'granted' ? '<button class="btn sm" data-act="notif-test">Tester</button>' : ''}</div>
    ${sw('posee', '🛋️ Soirées posées', 'Apéros, dîners, jeux chez quelqu’un')}
    ${sw('sortie', '🍻 Sorties', 'Bars, restos, ciné, concerts')}
    ${sw('rappels', '⏰ Rappel 1 h avant', 'Pour les plans où tu as dit « je viens »')}
    ${sw('dnd', '🔕 Ne pas déranger', 'Plus aucune notif tant que c’est activé')}

    <span class="label">App</span>
    ${installRow}

    <span class="label" id="bands">Tes bandes</span>
    ${S.groups.map((x) => `<button class="setting band ${x.id === S.groupId ? 'on' : ''}" data-act="switch-group" data-id="${x.id}"><div><b>👥 ${esc(x.name)}</b><small>Code ${esc(x.invite_code)}${x.id === S.groupId ? ' · ' + plural(S.members.length, 'pote', 'potes') : ''}</small></div><span class="${x.id === S.groupId ? 'band-on' : 'muted small'}">${x.id === S.groupId ? '✓ Affichée' : 'Afficher'}</span></button>`).join('')}
    ${g ? `<div class="profile-actions"><button class="btn sm" data-act="invite">📤 Inviter dans « ${esc(g.name)} »</button><button class="btn sm" data-act="copy-invite">🔗 Copier le lien</button></div>` : ''}
    ${bandForms()}
    ${g ? (view.confirm === 'leave' ? confirmRow(`Quitter « ${esc(g.name)} » ?`, 'leave-yes', 'Oui, quitter') : `<button class="danger" data-act="ask" data-c="leave">Quitter « ${esc(g.name)} »</button>`) : ''}

    <span class="label">Ton compte</span>
    <div class="setting col">
      <div><b>🔑 Ta clé de connexion</b><small>Pour utiliser ton compte sur un autre appareil, ou le retrouver si tu changes de téléphone. Envoie-la-toi (mail, notes…), mais ne la donne à personne : elle ouvre ton compte.</small></div>
      ${key ? `<div class="profile-actions"><button class="btn sm" data-act="key-share">📤 M’envoyer le lien</button><button class="btn sm" data-act="key-copy">Copier</button><button class="btn sm" data-act="key-qr">${view.keyQr ? 'Masquer le QR' : 'QR code'}</button></div>
      ${view.keyQr ? '<div class="qr-key" id="key-qr"></div><span class="hint">Scanne ce code avec l’autre téléphone : il s’ouvre directement sur ton compte.</span>' : ''}` : '<small>Clé indisponible sur cet appareil.</small>'}
    </div>
    ${view.confirm === 'logout' ? confirmRow('Sans ta clé, tu ne pourras pas revenir sur ce compte. Se déconnecter ?', 'logout-yes', 'Oui') : '<button class="btn" data-act="ask" data-c="logout">Se déconnecter de ce téléphone</button>'}
    ${view.confirm === 'delete' ? confirmRow('Effacer ton profil, tes plans et tes réponses ? C’est définitif.', 'delete-yes', 'Oui, supprimer') : '<button class="danger" data-act="ask" data-c="delete">Supprimer mon compte</button>'}
    <p class="foot">Ce soir ? · gratuit, sans pub, sans store. <a href="demo/">Voir la démo</a></p>
  </div>`;
}

function renderSplash() {
  const off = view.name === 'offline';
  return `<div class="screen splash no-fab">
    <div class="brand">Ce soir<span> ?</span></div>
    <p class="muted">${off ? '📡 Pas de réseau pour l’instant.' : 'Chargement…'}</p>
    ${off ? '<button class="btn" data-act="retry">Réessayer</button>' : ''}
  </div>`;
}

function render(resetScroll) {
  const app = $('#app');
  const prev = app.querySelector('.screen');
  const scroll = prev && !resetScroll ? prev.scrollTop : 0;
  const active = document.activeElement;
  const keep = active && active.id && app.contains(active) && active.tagName === 'INPUT' && active.type === 'text'
    ? { id: active.id, v: active.value, s: active.selectionStart } : null;
  if (view.name === 'onboard') syncOb();
  app.innerHTML = view.name === 'onboard' ? renderOnboard()
    : view.name === 'loading' || view.name === 'offline' ? renderSplash()
      : view.name === 'plan' ? renderPlan()
        : view.name === 'settings' ? renderSettings()
          : renderHome();
  const scr = app.querySelector('.screen');
  if (scr) scr.scrollTop = scroll;
  if (keep) {
    const el = document.getElementById(keep.id);
    if (el) { el.value = keep.v; el.focus({ preventScroll: true }); try { el.setSelectionRange(keep.s, keep.s); } catch (e) { /* champ sans curseur */ } }
  }
  if (view.keyQr) drawKeyQr();
}
function drawKeyQr() {
  const box = document.getElementById('key-qr');
  const k = getKey();
  if (!box || !k || !window.QRCode) return;
  try { new window.QRCode(box, { text: keyLink(k), width: 180, height: 180, colorDark: '#17121f', colorLight: '#ffffff', correctLevel: window.QRCode.CorrectLevel.M }); }
  catch (e) { box.textContent = 'QR indisponible'; }
}

/* ---------- Feuille « Proposer un plan » ---------- */
let draft = null;
let lastFocus = null;
function openSheet(editId) {
  if (!group()) { toast('Rejoins ou crée une bande d’abord'); return; }
  const p = editId ? plan(editId) : null;
  if (p) {
    const key = ['soir', 'demain', 'weekend'].find((k) => shortcut(k).day === dayStart(0, p.when)) || 'autre';
    draft = { editId, type: p.type, title: p.title, whenKey: key, day: dayStart(0, p.when), time: hhmm(p.when), timeTouched: true, location: p.location || '', max: p.max ? String(p.max) : '', note: p.note || '', items: p.items.map((i) => i.label), err: '', busy: false };
  } else {
    const sc = shortcut('soir');
    draft = { editId: null, type: 'posee', title: '', whenKey: 'soir', day: sc.day, time: sc.time, timeTouched: false, location: '', max: '', note: '', items: [], err: '', busy: false };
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
  const custom = draft.items.filter((l) => !ITEM_IDEAS.includes(l));
  const others = S.members.filter((m) => !isMe(m.id));
  const to = others.length
    ? `<span class="avatars" style="padding-top:9px">${others.slice(0, 7).map((m) => av(m.id)).join('')}${others.length > 7 ? `<span class="muted small" style="margin-left:6px">+${others.length - 7}</span>` : ''}</span>`
    : '<span class="muted small" style="padding-top:9px">Personne pour l’instant : invite tes potes !</span>';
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
      <div class="field"><span class="label">Envoyé à</span>${to}</div>
    </div>
    <div class="field"><span class="label">Qui ramène quoi ? <span class="opt">(optionnel)</span></span>
      <div class="chips">
        ${ITEM_IDEAS.map((i) => `<button class="pick ${draft.items.includes(i) ? 'on' : ''}" data-act="item-toggle" data-v="${esc(i)}" aria-pressed="${draft.items.includes(i)}">${esc(i)}</button>`).join('')}
        ${custom.map((l) => `<button class="pick on x" data-act="item-toggle" data-v="${esc(l)}" aria-label="Retirer ${esc(l)}">${esc(l)}</button>`).join('')}
      </div>
      <div class="composer"><input type="text" id="d-item" maxlength="40" placeholder="Autre chose… (ex. 🎲 Un jeu)" autocomplete="off" aria-label="Ajouter un truc à ramener"><button class="btn" data-act="item-add">Ajouter</button></div>
    </div>
    <div class="field"><label class="label" for="d-note">Un petit mot ? <span class="opt">(optionnel)</span></label>
      <textarea id="d-note" maxlength="300" placeholder="Ramenez à boire, je gère la bouffe">${esc(draft.note)}</textarea></div>
    <p class="err" id="d-err" ${draft.err ? '' : 'hidden'}>${esc(draft.err)}</p>
    <button class="btn primary" data-act="send" ${draft.busy ? 'disabled' : ''}>${draft.busy ? 'Envoi…' : editing ? 'Enregistrer les modifs' : 'Envoyer aux potes 🚀'}</button>`;
}
function addDraftItem() {
  const input = $('#d-item');
  const label = input.value.trim().replace(/\s+/g, ' ');
  if (!label) return;
  syncDraft();
  if (!draft.items.some((l) => l.toLowerCase() === label.toLowerCase())) draft.items.push(label);
  renderSheet();
  $('#d-item').focus();
}
async function submitDraft() {
  syncDraft();
  if (draft.busy) return;
  const title = draft.title.trim().replace(/\s+/g, ' ');
  const when = draftWhen();
  if (!title) draft.err = 'Donne un nom à ton plan, même court.';
  else if (when < now() - 10 * MIN) draft.err = 'Cette heure est déjà passée : choisis plus tard.';
  else draft.err = '';
  if (draft.err) { renderSheet(); (title ? $('#d-time') : $('#d-title')).focus(); return; }
  const maxN = parseInt(draft.max, 10);
  const max = maxN > 0 ? Math.min(maxN, 99) : null;
  const location = draft.location.trim();
  const note = draft.note.trim();
  const args = { p_type: draft.type, p_title: title, p_starts_at: new Date(when).toISOString(), p_location: location || null, p_max: max, p_note: note || null, p_items: draft.items };
  draft.busy = true;
  renderSheet();
  try {
    if (draft.editId) {
      const p = plan(draft.editId);
      const changes = [];
      if (p) {
        if (p.when !== when) changes.push('nouvelle heure : ' + fmtWhen(when));
        if ((p.location || '') !== location) changes.push(location ? 'nouveau lieu : ' + location : 'lieu retiré');
        if (p.title !== title) changes.push('nouveau nom');
        if (p.max !== max) changes.push(max ? `${max} places` : 'places illimitées');
      }
      const id = draft.editId;
      must(await sb.rpc('update_plan', { p_id: id, ...args, p_change_note: changes.length ? `📝 ${S.me.prenom} a modifié le plan : ${changes.join(', ')}` : null }));
      closeSheet();
      await loadSnapshot().catch(() => {});
      show('plan', id);
      toast(changes.length ? '✏️ Modifié : les potes sont prévenus' : 'Modifications enregistrées');
    } else {
      const id = must(await sb.rpc('create_plan', { p_group: S.groupId, ...args }));
      markSeen(id);
      closeSheet();
      await loadSnapshot().catch(() => {});
      saveCache();
      show('plan', id);
      const n = S.members.filter((m) => !isMe(m.id)).length;
      toast(n ? `🚀 Envoyé à ${plural(n, 'pote', 'potes')}` : '✅ Plan créé. Invite tes potes pour qu’ils le voient !');
    }
  } catch (e) {
    console.warn(e);
    draft.busy = false;
    draft.err = netErr(e) ? 'Pas de réseau : réessaie dans un instant.' : 'Le plan n’a pas pu être enregistré. Réessaie.';
    renderSheet();
  }
}

/* ---------- Événements ---------- */
const ACTIONS = {
  // Inscription
  'ob-mode'(el) {
    syncOb();
    ob.mode = el.dataset.m;
    if (ob.mode === 'create') ob.invite = null;
    ob.err = '';
    ob.errField = null;
    rerenderOnboard();
  },
  'ob-go'() { submitOnboard(); },
  'ob-key'() { submitKey(); },
  emoji(el) {
    if (view.name === 'onboard') { syncOb(); ob.emoji = el.dataset.e; ob.photo = null; rerenderOnboard(); }
    else saveProfile({ emoji: el.dataset.e, photo: null });
  },
  retry() { show('loading'); boot(); },
  // Accueil et plans
  open(el) { show('plan', el.dataset.id); },
  quick(el) { answer(el.dataset.id, el.dataset.s); },
  rsvp(el) { answer(view.planId, el.dataset.s); },
  new() { openSheet(); },
  settings() { show('settings'); },
  bands() {
    show('settings');
    const el = document.getElementById('bands');
    if (el) el.scrollIntoView({ block: 'start' });
  },
  back() { show('home'); },
  dispo() { toggleDispo(); },
  'tip-close'() { lsSet(LS.tip, true); render(); },
  'notif-enable'() { enableNotifs(); },
  async 'notif-test'() {
    const ok = await ensurePush({ test: true });
    toast(ok ? '🔔 Notif de test envoyée : elle arrive dans quelques secondes' : 'Ce navigateur ne reçoit pas le push. Essaie depuis l’app installée.');
    render();
  },
  install() { doInstall(); },
  invite() { shareInvite(); },
  'copy-invite'() { const g = group(); if (g) copyText(inviteLink(g), '🔗 Lien copié : envoie-le à tes potes'); },
  'invite-no'() { S.invite = null; render(); },
  async 'invite-yes'() {
    const i = S.invite;
    if (!i) return;
    S.invite = null;
    const ok = await joinBand(i.code);
    if (ok && i.plan) openPlanAnywhere(i.plan);
  },
  claim(el) { claimItem(el.dataset.id, true); },
  unclaim(el) { claimItem(el.dataset.id, false); },
  cal() { view.calOpen = !view.calOpen; view.shareOpen = false; render(); },
  ics() { const p = plan(view.planId); if (p) downloadIcs(p); },
  share() { const p = plan(view.planId); if (p) sharePlan(p); },
  'copy-plan'() { const p = plan(view.planId); if (p) copyText(planShareText(p) + '\n' + planLink(p), '📋 Texte copié, colle-le où tu veux'); },
  edit() { openSheet(view.planId); },
  'cancel-ask'() { view.confirm = 'cancel'; render(); },
  'cancel-no'() { view.confirm = null; render(); },
  async 'cancel-yes'() {
    const id = view.planId;
    try {
      must(await sb.rpc('cancel_plan', { p_id: id }));
      const p = plan(id);
      if (p) p.cancelled = true;
      show('home');
      toast('Plan annulé : les potes sont prévenus');
      soon('snap');
    } catch (e) { oops(e); }
  },
  // Réglages
  toggle(el) {
    const col = SETTING_COLS[el.dataset.key];
    if (col && S.me) saveProfile({ [col]: !S.me[col] });
  },
  'profile-edit'() { view.editProfile = !view.editProfile; render(); },
  'photo-remove'() { saveProfile({ photo: null }, 'Photo retirée'); },
  'switch-group'(el) { switchGroup(el.dataset.id).then(() => show('home')); },
  ask(el) { view.confirm = el.dataset.c; render(); },
  'confirm-no'() { view.confirm = null; render(); },
  'leave-yes'() { leaveBand(); },
  'logout-yes'() { logout(); },
  'delete-yes'() { deleteAccount(); },
  async 'key-share'() {
    const k = getKey();
    if (!k) return;
    const text = 'Ma clé « Ce soir ? » : ouvre ce lien sur mon autre appareil pour retrouver mon compte. (Ne pas partager)';
    if (navigator.share) {
      try { await navigator.share({ title: 'Ma clé Ce soir ?', text, url: keyLink(k) }); return; }
      catch (e) { if (e && e.name === 'AbortError') return; }
    }
    copyText(keyLink(k), '🔑 Lien copié : envoie-le-toi (mail, notes…)');
  },
  'key-copy'() { const k = getKey(); if (k) copyText(keyLink(k), '🔑 Lien copié : garde-le pour toi'); },
  'key-qr'() { view.keyQr = !view.keyQr; render(); },
  // Bannière
  nopen(el) { hideBanner(); closeSheet(); openPlanAnywhere(el.dataset.id); },
  async nrsvp(el) {
    const id = el.dataset.id;
    const s = el.dataset.s;
    let r = null;
    if (plan(id)) r = await answer(id, s, { quiet: true });
    else {
      try { r = must(await sb.rpc('answer_plan', { p_plan: id, p_status: s })) || { state: s }; soon('snap'); }
      catch (e) { oops(e, 'Ta réponse n’est pas passée.'); }
    }
    const box = $('#notif .nactions');
    if (box && r) box.outerHTML = `<div class="ndone">${r.state === 'attente' ? `⏳ Complet : tu es n°${r.rank} sur liste d’attente` : `C’est noté : ${STATUS[s].l} ${STATUS[s].e}`}</div>`;
    clearTimeout(bannerTimer);
    bannerTimer = setTimeout(hideBanner, 1800);
  },
  // Feuille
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
    const i = draft.items.indexOf(label);
    if (i >= 0) draft.items.splice(i, 1);
    else draft.items.push(label);
    renderSheet();
  },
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

document.addEventListener('submit', async (e) => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  const kind = form.dataset.form;
  const input = form.querySelector('input');
  const value = input ? input.value.trim().replace(/\s+/g, ' ') : '';
  if (!value) return;
  if (kind === 'join-band') { if (await joinBand(value)) input.value = ''; return; }
  if (kind === 'new-band') { if (await createBand(value)) input.value = ''; return; }
  if (kind === 'profile-name') { if (value !== S.me.prenom) saveProfile({ prenom: value }, '✏️ Prénom mis à jour'); return; }
  const p = plan(view.planId);
  if (!p) return;
  input.value = '';
  if (kind === 'comment') {
    await sendComment(p, value);
    const scr = $('#app .screen');
    if (scr) scr.scrollTop = scr.scrollHeight;
    const again = $('#comment-input');
    if (again) again.focus({ preventScroll: true });
  } else if (kind === 'item') {
    if (p.items.some((i) => i.label.toLowerCase() === value.toLowerCase())) { toast('C’est déjà dans la liste'); return; }
    addItem(p, value);
  }
});

document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.id !== 'ob-photo' && t.id !== 'set-photo') return;
  const file = t.files && t.files[0];
  if (!file) return;
  try {
    const data = await readPhoto(file);
    if (t.id === 'ob-photo') { syncOb(); ob.photo = data; rerenderOnboard(); }
    else saveProfile({ photo: data }, '📷 Photo mise à jour');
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
  if (e.key === 'Enter' && ['ob-name', 'ob-code', 'ob-band'].includes(e.target.id)) { e.preventDefault(); submitOnboard(); }
  if (e.key === 'Enter' && e.target.id === 'ob-key') { e.preventDefault(); submitKey(); }
});

// Glisser la bannière vers le haut pour la fermer.
let touchY = null;
$('#notif').addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; }, { passive: true });
$('#notif').addEventListener('touchmove', (e) => { if (touchY !== null && e.touches[0].clientY - touchY < -24) { hideBanner(); touchY = null; } }, { passive: true });

/* ---------- Service worker : hors ligne + notifications ---------- */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch(() => { /* pas grave : l'app marche sans */ });
  navigator.serviceWorker.addEventListener('message', (e) => {
    const d = e.data || {};
    if (!S.uid) return;
    if (d.type === 'push') {
      soon('snap');
      const x = d.data || {};
      const here = view.name === 'plan' && x.plan && view.planId === x.plan && ['reply', 'comment'].includes(x.kind);
      if (!d.shown && x.t && !here) showBanner({ title: x.t, body: x.b || '', planId: x.plan || null, rsvp: !!x.rsvp });
    } else if (d.type === 'refresh') {
      soon('snap');
    } else if (d.type === 'notif-click' && d.planId) {
      hideBanner();
      closeSheet();
      openPlanAnywhere(d.planId, STATUS[d.action] ? d.action : null);
    }
  });
}

// Session perdue (compte supprimé ailleurs, jeton expiré) : on retente avec la clé.
sb.auth.onAuthStateChange((event) => {
  if (event !== 'SIGNED_OUT' || signingOut || !S.uid) return;
  setTimeout(async () => {
    const k = getKey();
    if (k) {
      try { await signInWithKey(k); return; } catch (e) { if (netErr(e)) return; }
    }
    resetLocal();
    show('onboard');
    toast('Ta session a expiré : reconnecte-toi avec ta clé ou inscris-toi');
  }, 0);
});

/* ---------- Ouverture : liens d'invitation, de plan, de clé ---------- */
let launch = {};
function readLaunch() {
  const q = new URLSearchParams(location.search);
  const h = new URLSearchParams(location.hash.replace(/^#/, ''));
  launch = {
    plan: q.get('plan'),
    rsvp: q.get('rsvp'),
    isNew: q.has('new'),
    code: (q.get('g') || '').toUpperCase().replace(/[^A-Z0-9]/g, '') || null,
    key: h.get('cle') ? parseKey(h.get('cle')) : null,
  };
  if (location.search || location.hash) history.replaceState(null, '', location.pathname);
}
async function openPlanAnywhere(id, rsvp = null) {
  if (!plan(id)) {
    try {
      const row = must(await sb.from('plans').select('group_id').eq('id', id).maybeSingle());
      if (row && row.group_id !== S.groupId) await switchGroup(row.group_id);
    } catch (e) { /* hors ligne : on reste où on est */ }
  }
  if (!plan(id)) { toast(S.invite ? 'Rejoins la bande pour voir ce plan' : 'Ce plan n’existe plus'); return; }
  if (rsvp && STATUS[rsvp]) await answer(id, rsvp);
  show('plan', id);
}
async function handleLaunch() {
  const L = launch;
  launch = {};
  if (L.code) {
    const g = S.groups.find((x) => x.invite_code === L.code);
    if (g) await switchGroup(g.id);
    else {
      try {
        const r = await callJoin('GET', null, '?code=' + encodeURIComponent(L.code));
        if (r.ok) { S.invite = { code: L.code, name: r.name, members: r.members, plan: L.plan }; show('home'); }
        else toast('Ce lien d’invitation ne marche plus');
      } catch (e) { /* hors ligne */ }
      if (S.invite) return;
    }
  }
  if (L.plan) await openPlanAnywhere(L.plan, L.rsvp);
  else if (L.isNew && group()) openSheet();
}

async function boot() {
  if (booting) return;
  booting = true;
  try {
    let session = (await sb.auth.getSession()).data.session;
    // Lien « clé de connexion » ouvert sur ce téléphone
    if (launch.key) {
      const k = launch.key;
      launch.key = null;
      const current = session && session.user.email ? session.user.email.split('@')[0] : null;
      if (current !== k.l && (!session || confirm('Ce lien ouvre un autre compte. Te déconnecter du compte actuel sur ce téléphone ?'))) {
        try {
          if (session) await signOutLocal();
          session = await signInWithKey(k);
          toast('🔑 Compte retrouvé, bienvenue !');
        } catch (e) {
          session = (await sb.auth.getSession()).data.session;
          toast(netErr(e) ? '📡 Pas de réseau : rouvre le lien quand tu es connecté' : 'Cette clé ne correspond à aucun compte');
        }
      }
    }
    if (session && loadCache(session.user.id)) { S.uid = session.user.id; show('home'); }
    if (!session && getKey()) {
      try { session = await signInWithKey(getKey()); }
      catch (e) {
        if (netErr(e) && loadCache()) { S.offline = true; show('home'); return; }
        if (netErr(e)) { S.offline = true; show('offline'); return; }
        lsSet(LS.key, null); // clé refusée : compte supprimé
      }
    }
    if (!session) {
      resetLocal();
      if (launch.code) { ob.code = launch.code; peekInvite(launch.code); }
      show('onboard');
      return;
    }
    S.uid = session.user.id;
    await refreshAll();
  } finally {
    booting = false;
  }
}

/* ---------- Horloge et reprise ---------- */
function tick() {
  if (!S.uid || !S.ready || ['onboard', 'loading', 'offline'].includes(view.name)) return;
  render();
}
setInterval(tick, 30e3);
setInterval(() => { if (document.visibilityState === 'visible' && S.uid && S.groupId) soon('snap'); }, 120e3);
window.addEventListener('online', () => {
  if (!S.uid) { if (view.name === 'offline') boot(); return; }
  S.offline = false;
  soon('all');
  render();
});
window.addEventListener('offline', () => { if (S.uid) { S.offline = true; render(); } });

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

readLaunch();
render(true);
boot();
initQr();

// Accès pour les tests automatiques
window.CeSoir = { get state() { return S; }, get view() { return view; }, sb, refresh: () => soon('all') };

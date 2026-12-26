// « join » : crée un compte à partir d'un prénom et rejoint (ou crée) une bande.
// Pas d'e-mail ni de mot de passe à retenir : l'app garde un identifiant
// aléatoire sur le téléphone, et peut le transférer sur un autre appareil.
import { admin, clientIp, CORS, json } from '../_shared/common.ts';

// Adresse fictive (domaine réservé « .invalid ») : aucun e-mail n'est jamais envoyé.
const EMAIL_DOMAIN = 'membres.cesoir.invalid';

function randomId(len: number): string {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  return Array.from(crypto.getRandomValues(new Uint8Array(len)), (x) => chars[x % 32]).join('');
}

function clean(s: unknown, max: number): string {
  return typeof s === 'string' ? s.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function validTz(tz: unknown): string {
  try {
    if (typeof tz === 'string' && tz.length <= 64) { new Intl.DateTimeFormat('fr-FR', { timeZone: tz }); return tz; }
  } catch (_) { /* fuseau inconnu */ }
  return 'Europe/Paris';
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...CORS, 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS' } });
  }
  const ip = clientIp(req);

  // « Supprimer mon compte » : efface la personne et tout ce qu'elle a créé
  if (req.method === 'DELETE') {
    const jwt = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
    const { data: who, error } = jwt ? await admin.auth.getUser(jwt) : { data: null, error: true };
    if (error || !who?.user) return json({ ok: false, error: 'auth' }, 401);
    const { error: e } = await admin.auth.admin.deleteUser(who.user.id);
    if (e) {
      console.error('suppression impossible :', e.message);
      return json({ ok: false, error: 'suppression' }, 500);
    }
    return json({ ok: true });
  }

  // Aperçu d'une invitation : nom de la bande et nombre de potes
  if (req.method === 'GET') {
    const code = clean(new URL(req.url).searchParams.get('code'), 12).toUpperCase();
    if (!/^[A-Z0-9]{4,12}$/.test(code)) return json({ ok: false, error: 'code' }, 400);
    const { data: allowed } = await admin.rpc('svc_rate_ok', { p_key: 'peek:' + ip, p_max: 60, p_seconds: 3600 });
    if (!allowed) return json({ ok: false, error: 'rate' }, 429);
    const { data: g } = await admin.rpc('svc_find_group', { p_code: code });
    if (!g) return json({ ok: false, error: 'code' }, 404);
    return json({ ok: true, name: g.name, members: g.members });
  }

  if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch (_) { return json({ ok: false, error: 'json' }, 400); }

  const prenom = clean(b.prenom, 30);
  const emoji = clean(b.emoji, 16) || '😎';
  const photo = typeof b.photo === 'string' && b.photo.startsWith('data:image/') && b.photo.length <= 40000 ? b.photo : null;
  const code = clean(b.code, 12).toUpperCase() || null;
  const groupName = clean(b.groupName, 40);
  if (!prenom) return json({ ok: false, error: 'prenom' }, 400);
  if (!code && !groupName) return json({ ok: false, error: 'groupe' }, 400);

  // 40 inscriptions par heure et par réseau : toute une soirée peut rejoindre depuis le même Wi-Fi
  const { data: allowed } = await admin.rpc('svc_rate_ok', { p_key: 'join:' + ip, p_max: 40, p_seconds: 3600 });
  if (!allowed) return json({ ok: false, error: 'rate' }, 429);

  if (code) {
    const { data: g } = await admin.rpc('svc_find_group', { p_code: code, p_prenom: prenom });
    if (!g) return json({ ok: false, error: 'code' }, 404);
    if (g.taken) return json({ ok: false, error: 'pris', name: g.name }, 409);
  }

  const email = `${randomId(16)}@${EMAIL_DOMAIN}`;
  const password = randomId(32);
  const { data: created, error: e1 } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { name: prenom },
  });
  if (e1 || !created?.user) {
    console.error('création du compte impossible :', e1?.message);
    return json({ ok: false, error: 'compte' }, 500);
  }

  const { data: group, error: e2 } = await admin.rpc('svc_setup_member', {
    p_user: created.user.id, p_prenom: prenom, p_emoji: emoji, p_photo: photo, p_tz: validTz(b.tz),
    p_code: code, p_group_name: code ? null : groupName,
  });
  if (e2 || !group) {
    console.error('profil impossible :', e2?.message);
    await admin.auth.admin.deleteUser(created.user.id).catch(() => {});
    return json({ ok: false, error: e2?.message?.includes('Code invalide') ? 'code' : 'profil' }, 500);
  }

  return json({ ok: true, email, password, group });
});

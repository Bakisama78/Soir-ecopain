// « rsvp » : le bouton « Je viens » / « Peut-être » d'une notification.
// Le téléphone envoie un jeton signé reçu avec la notif : pas besoin d'ouvrir l'app.
import { admin, appSecrets, CORS, json, UUID_RE } from '../_shared/common.ts';
import { safeEqual, signToken } from '../_shared/webpush.ts';

const STATUSES = ['oui', 'peut_etre', 'non'];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ ok: false, error: 'method' }, 405);

  let b: Record<string, unknown>;
  try { b = await req.json(); } catch (_) { return json({ ok: false, error: 'json' }, 400); }
  const plan = String(b.plan || '');
  const user = String(b.user || '');
  const status = String(b.status || '');
  const token = String(b.token || '');
  if (!UUID_RE.test(plan) || !UUID_RE.test(user) || !STATUSES.includes(status) || !token) {
    return json({ ok: false, error: 'params' }, 400);
  }

  const secrets = await appSecrets();
  if (!secrets.cesoir_rsvp_secret || !safeEqual(token, await signToken(secrets.cesoir_rsvp_secret, `${plan}:${user}`))) {
    return json({ ok: false, error: 'token' }, 403);
  }

  const { data: p } = await admin.from('plans')
    .select('id, group_id, title, max_places, cancelled_at, created_by').eq('id', plan).maybeSingle();
  if (!p) return json({ ok: false, error: 'plan' }, 404);
  if (p.cancelled_at) return json({ ok: false, error: 'annule', title: p.title }, 409);

  const { data: member } = await admin.from('group_members')
    .select('user_id').eq('group_id', p.group_id).eq('user_id', user).maybeSingle();
  if (!member) return json({ ok: false, error: 'membre' }, 403);

  const { error } = await admin.from('responses')
    .upsert({ plan_id: plan, user_id: user, status }, { onConflict: 'plan_id,user_id' });
  if (error) {
    console.error('réponse non enregistrée :', error.message);
    return json({ ok: false, error: 'save' }, 500);
  }

  let state = status;
  let rank = 0;
  if (status === 'oui' && p.max_places) {
    const { data: going } = await admin.from('responses')
      .select('user_id, answered_at').eq('plan_id', plan).eq('status', 'oui').order('answered_at', { ascending: true });
    const idx = (going || []).findIndex((r) => r.user_id === user);
    if (idx >= p.max_places) { state = 'attente'; rank = idx - p.max_places + 1; }
  }
  const { data: orga } = await admin.from('profiles').select('prenom').eq('id', p.created_by).maybeSingle();
  return json({ ok: true, state, rank, title: p.title, orga: orga?.prenom || null });
});

// « notify » : appelée par la base à chaque événement (nouveau plan, réponse,
// commentaire, modification, annulation, rappel). Elle choisit qui prévenir,
// selon les réglages de chacun, et envoie les notifications push chiffrées.
import { admin, APP_URL, appSecrets, fmtWhen, lowerFirst, plural, TYPES } from '../_shared/common.ts';
import { generateVapidKeys, safeEqual, sendWebPush, signToken, type Vapid } from '../_shared/webpush.ts';

type Profile = {
  id: string; prenom: string; emoji: string; tz: string;
  notif_posee: boolean; notif_sortie: boolean; notif_rappels: boolean; dnd: boolean;
};
type Plan = {
  id: string; group_id: string; created_by: string; type: string; title: string; starts_at: string;
  location: string | null; max_places: number | null; cancelled_at: string | null;
};
type Resp = { user_id: string; status: string; answered_at: string };
type Msg = { to: string; t: string; b: string; tag: string; plan?: string; rsvp?: boolean; kind: string };
type Ev = Record<string, any>;

// Clés VAPID : créées au premier envoi puis rangées dans le coffre de la base
async function vapid(): Promise<Vapid> {
  let s = await appSecrets();
  if (!s.cesoir_vapid_private || !s.cesoir_vapid_public) {
    const k = await generateVapidKeys();
    const { error } = await admin.rpc('svc_store_vapid', { p_public: k.publicKey, p_private: k.privateKey });
    s = await appSecrets(true); // relu : si deux appels se croisent, une seule paire est gardée
    if (!s.cesoir_vapid_private || !s.cesoir_vapid_public) throw new Error('clés VAPID : ' + (error?.message || 'absentes'));
  }
  return { publicKey: s.cesoir_vapid_public, privateKey: s.cesoir_vapid_private, subject: APP_URL };
}

async function loadPlan(planId: string) {
  const { data: plan } = await admin.from('plans')
    .select('id, group_id, created_by, type, title, starts_at, location, max_places, cancelled_at')
    .eq('id', planId).maybeSingle();
  if (!plan) return null;
  const [{ data: members }, { data: responses }] = await Promise.all([
    admin.from('group_members')
      .select('user_id, profiles(id, prenom, emoji, tz, notif_posee, notif_sortie, notif_rappels, dnd)')
      .eq('group_id', plan.group_id),
    admin.from('responses').select('user_id, status, answered_at').eq('plan_id', planId),
  ]);
  const people = new Map<string, Profile>();
  for (const m of (members || []) as any[]) if (m.profiles) people.set(m.user_id, m.profiles as Profile);
  return { plan: plan as Plan, people, responses: (responses || []) as Resp[] };
}

// Les « oui » dans l'ordre d'arrivée ; au-delà des places max : liste d'attente
function confirmedOf(rows: Resp[], max: number | null): string[] {
  const going = rows.filter((r) => r.status === 'oui')
    .sort((a, b) => Date.parse(a.answered_at) - Date.parse(b.answered_at))
    .map((r) => r.user_id);
  return max ? going.slice(0, max) : going;
}

const who = (p: Profile | undefined, fallback = 'Un pote') => (p ? `${p.emoji} ${p.prenom}` : fallback);
const spot = (plan: Plan, id: string, p: Profile): Msg => ({
  to: id, t: '🎉 Une place s’est libérée, tu en es !', b: `${plan.title} · ${fmtWhen(plan.starts_at, p.tz)}`,
  tag: 'plan-' + plan.id, plan: plan.id, kind: 'spot',
});

async function build(ev: Ev): Promise<Msg[]> {
  if (ev.event === 'test') {
    return [{ to: ev.user_id, t: '🔔 C’est bon, les notifs marchent !', b: 'Les invitations de tes potes arriveront ici, même écran verrouillé.', tag: 'test', kind: 'test' }];
  }

  if (ev.event === 'comment') {
    const { data: c } = await admin.from('comments').select('plan_id, user_id, body, kind').eq('id', ev.comment_id).maybeSingle();
    if (!c || c.kind !== 'msg') return [];
    const ctx = await loadPlan(c.plan_id);
    if (!ctx) return [];
    const { plan, people, responses } = ctx;
    const { data: chat } = await admin.from('comments').select('user_id').eq('plan_id', c.plan_id).eq('kind', 'msg');
    const ids = new Set<string>([plan.created_by, ...responses.filter((r) => r.status !== 'non').map((r) => r.user_id), ...(chat || []).map((x) => x.user_id)]);
    ids.delete(c.user_id);
    const author = people.get(c.user_id);
    const body = c.body.length > 160 ? c.body.slice(0, 157) + '…' : c.body;
    return [...ids].flatMap((id) => {
      const p = people.get(id);
      if (!p || p.dnd) return [];
      return [{ to: id, t: `💬 ${author?.prenom ?? 'Un pote'} · ${plan.title}`, b: body, tag: 'chat-' + plan.id, plan: plan.id, kind: 'comment' }];
    });
  }

  if (!ev.plan_id) return [];
  const ctx = await loadPlan(ev.plan_id);
  if (!ctx) return [];
  const { plan, people, responses } = ctx;
  const creator = people.get(plan.created_by);
  const out: Msg[] = [];

  switch (ev.event) {
    case 'plan_created': {
      if (plan.cancelled_at) return [];
      const T = TYPES[plan.type] || TYPES.posee;
      for (const [id, p] of people) {
        if (id === plan.created_by || p.dnd) continue;
        if (plan.type === 'posee' ? !p.notif_posee : !p.notif_sortie) continue;
        out.push({
          to: id, t: `${who(creator)} propose : ${plan.title}`,
          b: `${T.e} ${fmtWhen(plan.starts_at, p.tz)}${plan.location ? ' · ' + plan.location : ''}`,
          tag: 'plan-' + plan.id, plan: plan.id, rsvp: true, kind: 'invite',
        });
      }
      return out;
    }

    case 'response': {
      if (plan.cancelled_at) return [];
      const max = plan.max_places;
      const after = confirmedOf(responses, max);
      // Avant ce changement : on remet l'ancienne réponse de la personne
      const beforeRows = responses.filter((r) => r.user_id !== ev.user_id);
      if (ev.old_status) beforeRows.push({ user_id: ev.user_id, status: ev.old_status, answered_at: ev.old_answered_at });
      const before = confirmedOf(beforeRows, max);

      const actor = people.get(ev.user_id);
      if (creator && actor && ev.user_id !== plan.created_by && !creator.dnd) {
        const status = responses.find((r) => r.user_id === ev.user_id)?.status ?? ev.status;
        const waiting = status === 'oui' && !after.includes(ev.user_id);
        const verb = waiting ? `est sur liste d’attente pour « ${plan.title} »`
          : status === 'oui' ? `vient à « ${plan.title} » 🎉`
          : status === 'peut_etre' ? `hésite pour « ${plan.title} » 🤔`
          : `ne peut pas venir à « ${plan.title} »`;
        out.push({
          to: plan.created_by, t: `${who(actor)} ${verb}`,
          b: plural(after.length, 'personne vient', 'personnes viennent') + (max ? ` sur ${max} places` : '') + ' pour l’instant',
          tag: 'replies-' + plan.id, plan: plan.id, kind: 'reply',
        });
      }
      for (const id of after) {
        if (before.includes(id) || id === ev.user_id) continue;
        const p = people.get(id);
        if (p && !p.dnd) out.push(spot(plan, id, p));
      }
      return out;
    }

    case 'plan_updated': {
      if (plan.cancelled_at) return [];
      const old = ev.old || {};
      const changes = (tz: string) => {
        const c: string[] = [];
        if (old.starts_at && Date.parse(old.starts_at) !== Date.parse(plan.starts_at)) c.push('🕗 ' + fmtWhen(plan.starts_at, tz));
        if ((old.location || '') !== (plan.location || '')) c.push(plan.location ? '📍 ' + plan.location : 'lieu retiré');
        if (old.title && old.title !== plan.title) c.push(`nouveau nom (avant : ${old.title})`);
        if ((old.max_places ?? null) !== (plan.max_places ?? null)) c.push(plan.max_places ? `🪑 ${plan.max_places} places` : 'places illimitées');
        return c.join(' · ');
      };
      for (const r of responses) {
        if (r.status === 'non' || r.user_id === plan.created_by) continue;
        const p = people.get(r.user_id);
        const text = p && !p.dnd ? changes(p.tz) : '';
        if (p && text) out.push({ to: r.user_id, t: `📝 ${creator?.prenom ?? 'L’orga'} a modifié « ${plan.title} »`, b: text, tag: 'plan-' + plan.id, plan: plan.id, kind: 'update' });
      }
      if ((old.max_places ?? null) !== (plan.max_places ?? null)) {
        const before = confirmedOf(responses, old.max_places ?? null);
        for (const id of confirmedOf(responses, plan.max_places)) {
          const p = people.get(id);
          if (!before.includes(id) && p && !p.dnd) out.push(spot(plan, id, p));
        }
      }
      return out;
    }

    case 'plan_cancelled': {
      for (const r of responses) {
        if (r.status === 'non' || r.user_id === plan.created_by) continue;
        const p = people.get(r.user_id);
        if (!p || p.dnd) continue;
        out.push({
          to: r.user_id, t: `❌ ${creator?.prenom ?? 'L’orga'} a annulé « ${plan.title} »`,
          b: `C’était prévu ${lowerFirst(fmtWhen(plan.starts_at, p.tz))}.`, tag: 'plan-' + plan.id, plan: plan.id, kind: 'cancel',
        });
      }
      return out;
    }

    case 'reminder': {
      if (plan.cancelled_at) return [];
      const confirmed = confirmedOf(responses, plan.max_places);
      const mins = Math.max(1, Math.round((Date.parse(plan.starts_at) - Date.now()) / 60000));
      const when = mins >= 50 ? 'Dans 1 h' : `Dans ${mins} min`;
      for (const id of confirmed) {
        const p = people.get(id);
        if (!p || p.dnd || !p.notif_rappels) continue;
        out.push({
          to: id, t: `⏰ ${when} : ${plan.title}`,
          b: plural(confirmed.length, 'personne vient', 'personnes viennent') + (plan.location ? ' · 📍 ' + plan.location : ''),
          tag: 'plan-' + plan.id, plan: plan.id, kind: 'reminder',
        });
      }
      return out;
    }
  }
  return [];
}

async function deliver(msgs: Msg[]) {
  if (!msgs.length) return { recipients: 0, devices: 0, sent: 0, failed: 0, removed: 0 };
  const [v, s] = await Promise.all([vapid(), appSecrets()]);
  const ids = [...new Set(msgs.map((m) => m.to))];
  const { data: subs } = await admin.from('push_subscriptions')
    .select('endpoint, user_id, p256dh, auth, failures').in('user_id', ids);
  const list = (subs || []) as { endpoint: string; user_id: string; p256dh: string; auth: string; failures: number }[];
  let sent = 0;
  let failed = 0;
  const gone: string[] = [];
  const ok: string[] = [];
  const broken = new Map<string, number>();

  await Promise.all(msgs.flatMap((m) => list.filter((x) => x.user_id === m.to).map(async (sub) => {
    const payload = {
      t: m.t, b: m.b, tag: m.tag, plan: m.plan, kind: m.kind, u: m.to,
      rsvp: m.rsvp && m.plan ? await signToken(s.cesoir_rsvp_secret, `${m.plan}:${m.to}`) : undefined,
    };
    const r = await sendWebPush(sub, payload, v, { ttl: m.kind === 'reminder' ? 3600 : 12 * 3600, urgency: 'high' });
    if (r.ok) { sent++; ok.push(sub.endpoint); return; }
    failed++;
    if (r.gone) gone.push(sub.endpoint);
    else broken.set(sub.endpoint, sub.failures + 1);
    console.warn('notif refusée par le service push :', r.status, r.error || '');
  })));

  if (gone.length) await admin.from('push_subscriptions').delete().in('endpoint', gone);
  for (const [endpoint, n] of broken) {
    if (n >= 5) await admin.from('push_subscriptions').delete().eq('endpoint', endpoint);
    else await admin.from('push_subscriptions').update({ failures: n }).eq('endpoint', endpoint);
  }
  if (ok.length) await admin.from('push_subscriptions').update({ last_ok_at: new Date().toISOString(), failures: 0 }).in('endpoint', [...new Set(ok)]);
  return { recipients: ids.length, devices: list.length, sent, failed, removed: gone.length };
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Méthode non permise', { status: 405 });
  const given = req.headers.get('x-cesoir-secret') || '';
  let secrets = await appSecrets();
  if (!safeEqual(given, secrets.cesoir_notify_secret || '')) {
    secrets = await appSecrets(true); // le secret a peut-être changé
    if (!safeEqual(given, secrets.cesoir_notify_secret || '')) return new Response('Interdit', { status: 403 });
  }
  let ev: Ev;
  try { ev = await req.json(); } catch (_) { return new Response('JSON invalide', { status: 400 }); }
  try {
    const msgs = await build(ev);
    const res = await deliver(msgs);
    console.log(JSON.stringify({ event: ev.event, messages: msgs.length, ...res }));
    return Response.json({ ok: true, messages: msgs.length, ...res });
  } catch (e) {
    console.error('notify', ev?.event, e);
    return Response.json({ ok: false, error: String((e as Error)?.message || e) }, { status: 500 });
  }
});

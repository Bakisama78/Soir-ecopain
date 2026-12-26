-- =====================================================================
--  Ce soir ? · base de données Supabase (v3, la vraie version)
--
--  Ce fichier décrit toute la base. Il est déjà appliqué sur le projet
--  Supabase « Ce soir ». Pour repartir de zéro sur un autre projet :
--  colle-le dans Supabase > SQL Editor, puis lance supabase/setup.sql
--  (adresse du projet, secrets, tâches planifiées).
--
--  Qui fait quoi :
--  - l'app (navigateur) lit et écrit avec la clé publique, et la sécurité
--    ligne par ligne (RLS) garantit que chacun ne voit que ses bandes ;
--  - la fonction « join » crée les comptes (prénom + code de la bande) ;
--  - des déclencheurs appellent la fonction « notify » à chaque nouveau
--    plan, réponse, commentaire ou modification : elle envoie les notifs ;
--  - la fonction « rsvp » enregistre « Je viens » depuis la notification.
-- =====================================================================

create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;

-- Fonctions internes : jamais appelables depuis l'app (schéma non exposé).
-- Les utilisateurs connectés peuvent seulement y lire les fonctions de
-- contrôle d'accès utilisées par la sécurité RLS (voir en bas du fichier).
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
alter default privileges in schema private revoke execute on functions from public;

-- ---------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------
create type public.plan_type   as enum ('posee', 'sortie');
create type public.rsvp_status as enum ('oui', 'peut_etre', 'non');

-- Code d'invitation : 6 caractères faciles à lire (sans I, O, 0, 1)
create or replace function private.gen_invite_code()
returns text language plpgsql volatile set search_path = '' as $$
declare
  chars constant text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  b bytea := extensions.gen_random_bytes(6);
  code text := '';
begin
  for i in 0..5 loop
    code := code || substr(chars, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return code;
end $$;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------

-- Réglages publics de l'app (adresse des fonctions, clé publique des notifs)
create table public.app_config (
  key   text primary key,
  value text not null
);

-- Un profil par compte
create table public.profiles (
  id             uuid primary key references auth.users on delete cascade,
  prenom         text not null check (char_length(btrim(prenom)) between 1 and 30),
  emoji          text not null default '😎' check (char_length(emoji) between 1 and 16),
  photo          text check (photo is null or (photo like 'data:image/%' and char_length(photo) <= 40000)),
  tz             text not null default 'Europe/Paris' check (char_length(tz) <= 64),
  notif_posee    boolean not null default true,   -- recevoir les soirées posées
  notif_sortie   boolean not null default true,   -- recevoir les sorties
  notif_rappels  boolean not null default true,   -- rappel 1 h avant
  dnd            boolean not null default false,  -- ne pas déranger
  created_at     timestamptz not null default now()
);

-- Où envoyer les notifs de chacun (une ligne par téléphone ou navigateur)
create table public.push_subscriptions (
  endpoint    text primary key check (endpoint like 'https://%' and char_length(endpoint) <= 1024),
  user_id     uuid not null references public.profiles on delete cascade,
  p256dh      text not null check (char_length(p256dh) between 60 and 200),
  auth        text not null check (char_length(auth) between 10 and 100),
  user_agent  text check (char_length(user_agent) <= 300),
  failures    int not null default 0,
  created_at  timestamptz not null default now(),
  last_ok_at  timestamptz
);
create index push_subscriptions_user on public.push_subscriptions (user_id);

-- Une bande de potes, qu'on rejoint avec un code
create table public.groups (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(btrim(name)) between 1 and 40),
  invite_code  text not null unique default private.gen_invite_code(),
  created_by   uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index groups_created_by on public.groups (created_by);

create table public.group_members (
  group_id   uuid references public.groups on delete cascade,
  user_id    uuid references public.profiles on delete cascade,
  joined_at  timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user on public.group_members (user_id);

-- Une proposition : soirée posée ou sortie
create table public.plans (
  id             uuid primary key default gen_random_uuid(),
  group_id       uuid not null references public.groups on delete cascade,
  created_by     uuid not null references public.profiles on delete cascade,
  type           public.plan_type not null,
  title          text not null check (char_length(btrim(title)) between 1 and 80),
  starts_at      timestamptz not null,
  location       text check (char_length(location) <= 120),
  max_places     int check (max_places is null or max_places between 1 and 99),
  note           text check (char_length(note) <= 300),
  cancelled_at   timestamptz,
  reminder_sent  boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index plans_group_date on public.plans (group_id, starts_at);
create index plans_created_by on public.plans (created_by);
create index plans_due_reminders on public.plans (starts_at) where not reminder_sent and cancelled_at is null;

-- Une réponse par personne et par plan. answered_at = ordre d'arrivée
-- (il sert à la liste d'attente quand les places sont limitées).
create table public.responses (
  plan_id      uuid references public.plans on delete cascade,
  user_id      uuid references public.profiles on delete cascade,
  status       public.rsvp_status not null,
  answered_at  timestamptz not null default now(),
  primary key (plan_id, user_id)
);
create index responses_user on public.responses (user_id);

-- « Qui ramène quoi »
create table public.plan_items (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references public.plans on delete cascade,
  label       text not null check (char_length(btrim(label)) between 1 and 40),
  claimed_by  uuid references public.profiles on delete set null,
  created_by  uuid not null references public.profiles on delete cascade,
  created_at  timestamptz not null default now()
);
create unique index plan_items_unique_label on public.plan_items (plan_id, lower(label));
create index plan_items_claimed_by on public.plan_items (claimed_by);
create index plan_items_created_by on public.plan_items (created_by);

-- « Dispo ce soir » : visible par la bande jusqu'à until (5 h du matin)
create table public.availability (
  group_id  uuid references public.groups on delete cascade,
  user_id   uuid references public.profiles on delete cascade,
  until     timestamptz not null,
  primary key (group_id, user_id)
);
create index availability_user on public.availability (user_id);

-- La discussion sous un plan (kind = 'sys' pour « Léa a modifié le plan »)
create table public.comments (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references public.plans on delete cascade,
  user_id     uuid not null references public.profiles on delete cascade,
  body        text not null check (char_length(btrim(body)) between 1 and 500),
  kind        text not null default 'msg' check (kind in ('msg', 'sys')),
  created_at  timestamptz not null default now()
);
create index comments_plan on public.comments (plan_id, created_at);
create index comments_user on public.comments (user_id);

-- Anti-abus : nombre de créations de compte par adresse IP
create table private.rate_limits (
  key  text not null,
  at   timestamptz not null default now()
);
create index rate_limits_key on private.rate_limits (key, at);

-- ---------------------------------------------------------------------
-- Fonctions de contrôle d'accès (utilisées par la sécurité RLS)
-- ---------------------------------------------------------------------
create or replace function private.is_member(g uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members
    where group_id = g and user_id = (select auth.uid())
  );
$$;

create or replace function private.can_see_plan(p uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.plans pl
    join public.group_members gm on gm.group_id = pl.group_id
    where pl.id = p and gm.user_id = (select auth.uid())
  );
$$;

-- Plan visible ET pas annulé : on peut y répondre, prendre un truc à ramener
create or replace function private.plan_open(p uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.plans pl
    join public.group_members gm on gm.group_id = pl.group_id
    where pl.id = p and pl.cancelled_at is null and gm.user_id = (select auth.uid())
  );
$$;

create or replace function private.shares_group(other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members a
    join public.group_members b on a.group_id = b.group_id
    where a.user_id = (select auth.uid()) and b.user_id = other
  );
$$;

-- ---------------------------------------------------------------------
-- Sécurité ligne par ligne : chacun ne voit que ses bandes
-- ---------------------------------------------------------------------
alter table public.app_config         enable row level security;
alter table public.profiles           enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.groups             enable row level security;
alter table public.group_members      enable row level security;
alter table public.plans              enable row level security;
alter table public.responses          enable row level security;
alter table public.plan_items         enable row level security;
alter table public.availability       enable row level security;
alter table public.comments           enable row level security;

create policy "config lisible" on public.app_config for select to authenticated using (true);

create policy "profils visibles" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_group(id));
create policy "je modifie mon profil" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- push_subscriptions : aucune politique, l'app passe par des fonctions dédiées

create policy "mes bandes" on public.groups for select to authenticated
  using (private.is_member(id));

create policy "membres visibles" on public.group_members for select to authenticated
  using (private.is_member(group_id));
create policy "je quitte une bande" on public.group_members for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "plans visibles" on public.plans for select to authenticated
  using (private.is_member(group_id));
create policy "je propose" on public.plans for insert to authenticated
  with check (created_by = (select auth.uid()) and private.is_member(group_id));
create policy "je modifie mes plans" on public.plans for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));

create policy "réponses visibles" on public.responses for select to authenticated
  using (private.can_see_plan(plan_id));
create policy "je réponds" on public.responses for insert to authenticated
  with check (user_id = (select auth.uid()) and private.plan_open(plan_id));
create policy "je change ma réponse" on public.responses for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()) and private.plan_open(plan_id));

create policy "trucs visibles" on public.plan_items for select to authenticated
  using (private.can_see_plan(plan_id));
create policy "j'ajoute un truc" on public.plan_items for insert to authenticated
  with check (created_by = (select auth.uid()) and private.plan_open(plan_id));
create policy "je prends ou rends un truc" on public.plan_items for update to authenticated
  using (private.plan_open(plan_id) and (claimed_by is null or claimed_by = (select auth.uid())))
  with check (claimed_by is null or claimed_by = (select auth.uid()));
create policy "je retire un truc" on public.plan_items for delete to authenticated
  using (created_by = (select auth.uid()) or exists (
    select 1 from public.plans p where p.id = plan_id and p.created_by = (select auth.uid())
  ));

create policy "dispos visibles" on public.availability for select to authenticated
  using (private.is_member(group_id));
create policy "je me dis dispo" on public.availability for insert to authenticated
  with check (user_id = (select auth.uid()) and private.is_member(group_id));
create policy "je prolonge ma dispo" on public.availability for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "je ne suis plus dispo" on public.availability for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "commentaires visibles" on public.comments for select to authenticated
  using (private.can_see_plan(plan_id));
create policy "je commente" on public.comments for insert to authenticated
  with check (user_id = (select auth.uid()) and private.can_see_plan(plan_id) and (kind = 'msg' or exists (
    select 1 from public.plans p where p.id = plan_id and p.created_by = (select auth.uid())
  )));
create policy "je supprime mes commentaires" on public.comments for delete to authenticated
  using (user_id = (select auth.uid()));

-- Droits par colonne : l'app ne peut toucher qu'aux colonnes prévues
revoke all on all tables in schema public from anon, authenticated;
grant select on public.app_config, public.profiles, public.groups, public.group_members, public.plans,
  public.responses, public.plan_items, public.availability, public.comments to authenticated;
grant update (prenom, emoji, photo, tz, notif_posee, notif_sortie, notif_rappels, dnd) on public.profiles to authenticated;
grant delete on public.group_members to authenticated;
grant insert (group_id, created_by, type, title, starts_at, location, max_places, note) on public.plans to authenticated;
grant update (type, title, starts_at, location, max_places, note, cancelled_at) on public.plans to authenticated;
grant insert (plan_id, user_id, status) on public.responses to authenticated;
grant update (status) on public.responses to authenticated;
grant insert (plan_id, label, created_by) on public.plan_items to authenticated;
grant update (claimed_by) on public.plan_items to authenticated;
grant delete on public.plan_items to authenticated;
grant insert (group_id, user_id, until) on public.availability to authenticated;
grant update (until) on public.availability to authenticated;
grant delete on public.availability to authenticated;
grant insert (plan_id, user_id, body, kind) on public.comments to authenticated;
grant delete on public.comments to authenticated;

-- ---------------------------------------------------------------------
-- Automatismes
-- ---------------------------------------------------------------------

-- Changer de réponse remet en fin de file ; redire la même chose garde sa place.
create or replace function private.touch_answered_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    new.answered_at := old.answered_at;
  else
    new.answered_at := now();
  end if;
  return new;
end $$;
create trigger responses_answered_at
  before insert or update on public.responses
  for each row execute function private.touch_answered_at();

-- Rappel 1 h avant : seulement si le plan est prévu assez longtemps à l'avance
-- (sinon l'invitation vient de partir, inutile d'en rajouter).
create or replace function private.plan_defaults()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.reminder_sent := new.starts_at < now() + interval '90 minutes';
  else
    new.updated_at := now();
    if new.starts_at is distinct from old.starts_at then
      new.reminder_sent := new.starts_at < now() + interval '90 minutes';
    end if;
  end if;
  return new;
end $$;
create trigger plans_defaults
  before insert or update on public.plans
  for each row execute function private.plan_defaults();

-- Envoie un événement à la fonction « notify » (sans jamais bloquer l'app)
create or replace function private.notify_event(payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  fn_url text;
  secret text;
begin
  select value into fn_url from public.app_config where key = 'functions_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'cesoir_notify_secret';
  if fn_url is null or secret is null then
    return;
  end if;
  perform net.http_post(
    url := fn_url || '/notify',
    body := payload,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cesoir-secret', secret),
    timeout_milliseconds := 20000
  );
exception when others then
  raise warning 'Ce soir : notification non envoyée (%)', sqlerrm;
end $$;

create or replace function private.on_plan_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify_event(jsonb_build_object('event', 'plan_created', 'plan_id', new.id));
  return null;
end $$;
create trigger plans_notify_insert
  after insert on public.plans
  for each row execute function private.on_plan_insert();

create or replace function private.on_plan_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.cancelled_at is null and new.cancelled_at is not null then
    perform private.notify_event(jsonb_build_object('event', 'plan_cancelled', 'plan_id', new.id));
  elsif new.cancelled_at is null and (
       new.title is distinct from old.title
    or new.starts_at is distinct from old.starts_at
    or new.location is distinct from old.location
    or new.max_places is distinct from old.max_places
    or new.type is distinct from old.type) then
    perform private.notify_event(jsonb_build_object(
      'event', 'plan_updated', 'plan_id', new.id,
      'old', jsonb_build_object('title', old.title, 'starts_at', old.starts_at,
                                'location', old.location, 'max_places', old.max_places)));
  end if;
  return null;
end $$;
create trigger plans_notify_update
  after update on public.plans
  for each row execute function private.on_plan_update();

create or replace function private.on_response_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.status = old.status then
    return null;
  end if;
  -- L'orga qui dit « oui » en créant son plan : rien à annoncer.
  if tg_op = 'INSERT' and exists (select 1 from public.plans where id = new.plan_id and created_by = new.user_id) then
    return null;
  end if;
  perform private.notify_event(jsonb_build_object(
    'event', 'response', 'plan_id', new.plan_id, 'user_id', new.user_id, 'status', new.status,
    'old_status', case when tg_op = 'UPDATE' then old.status end,
    'old_answered_at', case when tg_op = 'UPDATE' then old.answered_at end));
  return null;
end $$;
create trigger responses_notify
  after insert or update on public.responses
  for each row execute function private.on_response_change();

create or replace function private.on_comment_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'msg' then
    perform private.notify_event(jsonb_build_object('event', 'comment', 'comment_id', new.id));
  end if;
  return null;
end $$;
create trigger comments_notify
  after insert on public.comments
  for each row execute function private.on_comment_insert();

-- Rappels 1 h avant (lancé toutes les 5 minutes par pg_cron, voir setup.sql)
create or replace function private.send_due_reminders()
returns void language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in
    update public.plans set reminder_sent = true
    where not reminder_sent and cancelled_at is null
      and starts_at > now() and starts_at <= now() + interval '60 minutes'
    returning id
  loop
    perform private.notify_event(jsonb_build_object('event', 'reminder', 'plan_id', r.id));
  end loop;
end $$;

-- Ménage quotidien
create or replace function private.cleanup()
returns void language plpgsql security definer set search_path = '' as $$
begin
  delete from public.availability where until < now() - interval '1 day';
  delete from private.rate_limits where at < now() - interval '1 day';
  -- Bandes devenues vides (tout le monde est parti ou a supprimé son compte)
  delete from public.groups g
   where g.created_at < now() - interval '1 day'
     and not exists (select 1 from public.group_members m where m.group_id = g.id);
end $$;

-- ---------------------------------------------------------------------
-- Fonctions appelées par l'app (utilisateur connecté)
-- ---------------------------------------------------------------------

-- Tout ce qu'il faut pour afficher une bande, en un seul appel
-- (les photos de profil sont chargées à part, elles changent rarement)
create or replace function public.group_snapshot(p_group uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'group', (select jsonb_build_object('id', g.id, 'name', g.name, 'invite_code', g.invite_code, 'created_by', g.created_by)
              from public.groups g where g.id = p_group),
    'plans', coalesce((
      select jsonb_agg(jsonb_build_object(
          'id', pl.id, 'type', pl.type, 'title', pl.title, 'starts_at', pl.starts_at,
          'location', pl.location, 'max_places', pl.max_places, 'note', pl.note,
          'created_by', pl.created_by, 'cancelled_at', pl.cancelled_at, 'created_at', pl.created_at,
          'responses', coalesce((select jsonb_agg(jsonb_build_object('user_id', r.user_id, 'status', r.status, 'answered_at', r.answered_at))
                                 from public.responses r where r.plan_id = pl.id), '[]'::jsonb),
          'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'label', i.label, 'claimed_by', i.claimed_by, 'created_by', i.created_by) order by i.created_at)
                             from public.plan_items i where i.plan_id = pl.id), '[]'::jsonb),
          'comments', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'user_id', c.user_id, 'body', c.body, 'kind', c.kind, 'created_at', c.created_at) order by c.created_at)
                                from public.comments c where c.plan_id = pl.id), '[]'::jsonb)
        ) order by pl.starts_at)
      from public.plans pl
      where pl.group_id = p_group and pl.starts_at > now() - interval '12 hours'), '[]'::jsonb),
    'availability', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', a.user_id, 'until', a.until))
      from public.availability a where a.group_id = p_group and a.until > now()), '[]'::jsonb),
    'now', now()
  );
$$;

-- Proposer un plan : le plan, ce qu'il faut ramener et le « oui » de l'orga, d'un coup
create or replace function public.create_plan(
  p_group uuid, p_type public.plan_type, p_title text, p_starts_at timestamptz,
  p_location text default null, p_max int default null, p_note text default null, p_items text[] default '{}')
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  new_id uuid;
  uid uuid := (select auth.uid());
begin
  insert into public.plans (group_id, created_by, type, title, starts_at, location, max_places, note)
  values (p_group, uid, p_type, btrim(p_title), p_starts_at, nullif(btrim(p_location), ''), p_max, nullif(btrim(p_note), ''))
  returning id into new_id;
  insert into public.responses (plan_id, user_id, status) values (new_id, uid, 'oui');
  insert into public.plan_items (plan_id, label, created_by)
  select new_id, btrim(x), uid from unnest(coalesce(p_items, '{}')) x where btrim(x) <> ''
  on conflict do nothing;
  return new_id;
end $$;

-- Modifier son plan (et prévenir la discussion de ce qui a changé)
create or replace function public.update_plan(
  p_id uuid, p_type public.plan_type, p_title text, p_starts_at timestamptz,
  p_location text default null, p_max int default null, p_note text default null,
  p_items text[] default '{}', p_change_note text default null)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  update public.plans
     set type = p_type, title = btrim(p_title), starts_at = p_starts_at,
         location = nullif(btrim(p_location), ''), max_places = p_max, note = nullif(btrim(p_note), '')
   where id = p_id and created_by = uid and cancelled_at is null;
  if not found then
    raise exception 'Plan introuvable ou annulé';
  end if;
  delete from public.plan_items
   where plan_id = p_id
     and lower(label) <> all (select lower(btrim(x)) from unnest(coalesce(p_items, '{}')) x);
  insert into public.plan_items (plan_id, label, created_by)
  select p_id, btrim(x), uid from unnest(coalesce(p_items, '{}')) x where btrim(x) <> ''
  on conflict do nothing;
  if nullif(btrim(p_change_note), '') is not null then
    insert into public.comments (plan_id, user_id, body, kind) values (p_id, uid, left(btrim(p_change_note), 500), 'sys');
  end if;
end $$;

create or replace function public.cancel_plan(p_id uuid)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  update public.plans set cancelled_at = now()
   where id = p_id and created_by = (select auth.uid()) and cancelled_at is null;
  if not found then
    raise exception 'Plan introuvable';
  end if;
end $$;

-- Répondre à un plan. Renvoie la place obtenue (liste d'attente comprise).
create or replace function public.answer_plan(p_plan uuid, p_status public.rsvp_status)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  maxp int;
  pos int;
begin
  insert into public.responses (plan_id, user_id, status) values (p_plan, uid, p_status)
  on conflict (plan_id, user_id) do update set status = excluded.status;
  if p_status <> 'oui' then
    return jsonb_build_object('state', p_status);
  end if;
  select max_places into maxp from public.plans where id = p_plan;
  select count(*) into pos from public.responses r
   where r.plan_id = p_plan and r.status = 'oui'
     and r.answered_at <= (select answered_at from public.responses where plan_id = p_plan and user_id = uid);
  if maxp is not null and pos > maxp then
    return jsonb_build_object('state', 'attente', 'rank', pos - maxp);
  end if;
  return jsonb_build_object('state', 'oui');
end $$;

-- « Dispo ce soir » : jusqu'à p_until, ou plus dispo si p_until est vide
create or replace function public.set_dispo(p_group uuid, p_until timestamptz)
returns void language plpgsql security invoker set search_path = '' as $$
begin
  if p_until is null or p_until <= now() then
    delete from public.availability where group_id = p_group and user_id = (select auth.uid());
  else
    insert into public.availability (group_id, user_id, until)
    values (p_group, (select auth.uid()), least(p_until, now() + interval '24 hours'))
    on conflict (group_id, user_id) do update set until = excluded.until;
  end if;
end $$;

-- Rejoindre une autre bande avec son code (null si le code est inconnu).
-- Au-delà de 20 codes faux en une heure, on bloque (pour empêcher de deviner les codes).
create or replace function public.join_group(p_code text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  g public.groups;
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'Non connecté';
  end if;
  select * into g from public.groups where invite_code = upper(btrim(p_code));
  if g.id is null then
    if not public.svc_rate_ok('joinfail:' || uid, 20, 3600) then
      raise exception 'Trop d’essais, réessaie dans une heure';
    end if;
    return null;
  end if;
  insert into public.group_members (group_id, user_id) values (g.id, uid) on conflict do nothing;
  return jsonb_build_object('id', g.id, 'name', g.name, 'invite_code', g.invite_code);
end $$;

-- Créer une nouvelle bande (10 par jour au maximum)
create or replace function public.create_group(p_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  g public.groups;
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'Non connecté';
  end if;
  if not public.svc_rate_ok('newgroup:' || uid, 10, 86400) then
    raise exception 'Trop de bandes créées aujourd’hui, réessaie demain';
  end if;
  insert into public.groups (name, created_by) values (btrim(p_name), uid) returning * into g;
  insert into public.group_members (group_id, user_id) values (g.id, uid);
  return jsonb_build_object('id', g.id, 'name', g.name, 'invite_code', g.invite_code);
end $$;

-- Abonnement aux notifs de ce téléphone (réattribué si le téléphone change de compte)
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_ua text default null)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then
    raise exception 'Non connecté';
  end if;
  insert into public.push_subscriptions (endpoint, user_id, p256dh, auth, user_agent)
  values (p_endpoint, uid, p_p256dh, p_auth, left(p_ua, 300))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        user_agent = excluded.user_agent, failures = 0;
  -- 10 appareils maximum par personne
  delete from public.push_subscriptions
   where user_id = uid and endpoint not in (
     select endpoint from public.push_subscriptions where user_id = uid order by created_at desc limit 10);
end $$;

create or replace function public.delete_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = (select auth.uid());
$$;

-- Notif de test sur mes appareils (10 par heure au maximum)
create or replace function public.send_test_push()
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Non connecté';
  end if;
  if not public.svc_rate_ok('testpush:' || (select auth.uid()), 10, 3600) then
    return;
  end if;
  perform private.notify_event(jsonb_build_object('event', 'test', 'user_id', (select auth.uid())));
end $$;

-- ---------------------------------------------------------------------
-- Fonctions réservées aux fonctions serveur (clé secrète uniquement)
-- ---------------------------------------------------------------------
create or replace function public.svc_secrets()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(name, decrypted_secret), '{}'::jsonb)
  from vault.decrypted_secrets where name like 'cesoir\_%';
$$;

-- Clés des notifs : créées une seule fois, par la fonction « notify »
create or replace function public.svc_store_vapid(p_public text, p_private text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from vault.secrets where name = 'cesoir_vapid_private') then
    return;
  end if;
  perform vault.create_secret(p_private, 'cesoir_vapid_private');
  perform vault.create_secret(p_public, 'cesoir_vapid_public');
  insert into public.app_config (key, value) values ('vapid_public_key', p_public)
  on conflict (key) do update set value = excluded.value;
end $$;

-- true si l'action est permise (au plus p_max fois en p_seconds)
create or replace function public.svc_rate_ok(p_key text, p_max int, p_seconds int)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  select count(*) into n from private.rate_limits
   where key = p_key and at > now() - make_interval(secs => p_seconds);
  if n >= p_max then
    return false;
  end if;
  insert into private.rate_limits (key) values (p_key);
  return true;
end $$;

-- Infos sur une bande à partir de son code (pour l'écran d'inscription)
create or replace function public.svc_find_group(p_code text, p_prenom text default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'id', g.id, 'name', g.name,
    'members', (select count(*) from public.group_members m where m.group_id = g.id),
    'taken', p_prenom is not null and exists (
      select 1 from public.group_members m join public.profiles p on p.id = m.user_id
      where m.group_id = g.id and lower(btrim(p.prenom)) = lower(btrim(p_prenom))))
  from public.groups g where g.invite_code = upper(btrim(p_code));
$$;

-- Crée le profil d'un nouveau compte et l'ajoute à sa bande (ou crée la bande)
create or replace function public.svc_setup_member(
  p_user uuid, p_prenom text, p_emoji text, p_photo text, p_tz text, p_code text, p_group_name text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  g public.groups;
begin
  insert into public.profiles (id, prenom, emoji, photo, tz)
  values (p_user, btrim(p_prenom), coalesce(nullif(p_emoji, ''), '😎'), p_photo, coalesce(nullif(p_tz, ''), 'Europe/Paris'));
  if p_code is not null then
    select * into g from public.groups where invite_code = upper(btrim(p_code));
    if g.id is null then
      raise exception 'Code invalide';
    end if;
  else
    insert into public.groups (name, created_by) values (btrim(p_group_name), p_user) returning * into g;
  end if;
  insert into public.group_members (group_id, user_id) values (g.id, p_user) on conflict do nothing;
  return jsonb_build_object('id', g.id, 'name', g.name, 'invite_code', g.invite_code);
end $$;

-- ---------------------------------------------------------------------
-- Qui peut appeler quoi
-- ---------------------------------------------------------------------
revoke execute on all functions in schema public from public, anon;
revoke execute on function public.svc_secrets(), public.svc_store_vapid(text, text),
  public.svc_rate_ok(text, int, int), public.svc_find_group(text, text),
  public.svc_setup_member(uuid, text, text, text, text, text, text) from authenticated;
grant execute on function public.svc_secrets(), public.svc_store_vapid(text, text),
  public.svc_rate_ok(text, int, int), public.svc_find_group(text, text),
  public.svc_setup_member(uuid, text, text, text, text, text, text) to service_role;
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_member(uuid), private.can_see_plan(uuid),
  private.plan_open(uuid), private.shares_group(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Temps réel : l'app se met à jour dès qu'un pote répond
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table
  public.plans, public.responses, public.plan_items, public.availability,
  public.comments, public.group_members, public.profiles;

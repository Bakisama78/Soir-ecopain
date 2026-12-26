-- =====================================================================
--  Ce soir ? · base de données Supabase (v2)
--  À coller tel quel dans Supabase > SQL Editor > New query > Run.
--
--  Couvre tout ce que montre la démo : groupes, plans, réponses,
--  liste d'attente, « qui ramène quoi », « dispo ce soir »,
--  commentaires, préférences et abonnements aux notifications.
-- =====================================================================

-- ---------- Types ----------
create type plan_type   as enum ('posee', 'sortie');
create type rsvp_status as enum ('oui', 'peut_etre', 'non');

-- ---------- Tables ----------

-- Un profil par compte (lié à Supabase Auth)
create table profiles (
  id             uuid primary key references auth.users on delete cascade,
  prenom         text not null check (char_length(prenom) between 1 and 30),
  emoji          text not null default '😎',
  avatar_url     text,
  notif_posee    boolean not null default true,  -- recevoir les soirées posées
  notif_sortie   boolean not null default true,  -- recevoir les sorties
  notif_rappels  boolean not null default true,  -- rappel 1 h avant
  dnd            boolean not null default false, -- ne pas déranger
  created_at     timestamptz not null default now()
);

-- Où envoyer les notifications de chaque personne (un téléphone = une ligne)
create table push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references profiles on delete cascade,
  kind        text not null check (kind in ('webpush', 'expo')),
  endpoint    text not null unique,   -- adresse Web Push, ou jeton Expo
  keys        jsonb,                  -- clés p256dh et auth (Web Push)
  created_at  timestamptz not null default now()
);

-- Un groupe de potes, rejoint avec un code à 6 caractères
create table groups (
  id           uuid primary key default gen_random_uuid(),
  name         text not null check (char_length(name) between 1 and 40),
  invite_code  text not null unique default upper(substr(md5(random()::text), 1, 6)),
  created_by   uuid references profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);

create table group_members (
  group_id   uuid references groups on delete cascade,
  user_id    uuid references profiles on delete cascade,
  joined_at  timestamptz not null default now(),
  primary key (group_id, user_id)
);

-- Une proposition de soirée posée ou de sortie
create table plans (
  id             uuid primary key default gen_random_uuid(),
  group_id       uuid not null references groups on delete cascade,
  created_by     uuid not null references profiles on delete cascade,
  type           plan_type not null,
  title          text not null check (char_length(title) between 1 and 80),
  starts_at      timestamptz not null,
  location       text check (char_length(location) <= 120), -- adresse ou lien Google Maps
  max_places     int check (max_places is null or max_places between 1 and 99),
  note           text check (char_length(note) <= 300),
  reminder_sent  boolean not null default false,            -- rappel 1 h avant déjà envoyé
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index plans_group_date on plans (group_id, starts_at);

-- La réponse de chaque pote (une seule par personne et par plan).
-- answered_at donne l'ordre d'arrivée : il sert à la liste d'attente.
create table responses (
  plan_id      uuid references plans on delete cascade,
  user_id      uuid references profiles on delete cascade,
  status       rsvp_status not null,
  answered_at  timestamptz not null default now(),
  primary key (plan_id, user_id)
);

-- « Qui ramène quoi » : chaque truc peut être pris par une personne
create table plan_items (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references plans on delete cascade,
  label       text not null check (char_length(label) between 1 and 40),
  claimed_by  uuid references profiles on delete set null,
  created_by  uuid not null references profiles on delete cascade,
  created_at  timestamptz not null default now()
);
create index plan_items_plan on plan_items (plan_id);

-- « Dispo ce soir » : visible par le groupe jusqu'à until (5 h du matin dans l'app)
create table availability (
  group_id  uuid references groups on delete cascade,
  user_id   uuid references profiles on delete cascade,
  until     timestamptz not null,
  primary key (group_id, user_id)
);

-- La discussion sous un plan
create table comments (
  id          uuid primary key default gen_random_uuid(),
  plan_id     uuid not null references plans on delete cascade,
  user_id     uuid not null references profiles on delete cascade,
  body        text not null check (char_length(body) between 1 and 500),
  created_at  timestamptz not null default now()
);
create index comments_plan on comments (plan_id, created_at);

-- ---------- Automatismes ----------

-- Changer sa réponse remet en fin de file ; redire la même chose garde sa place.
create or replace function touch_answered_at()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.answered_at := now();
  elsif new.status is distinct from old.status then
    new.answered_at := now();
  else
    new.answered_at := old.answered_at;
  end if;
  return new;
end $$;
create trigger responses_answered_at
  before insert or update on responses
  for each row execute function touch_answered_at();

-- Modifier un plan met à jour updated_at, et relance le rappel si l'heure change.
create or replace function touch_plan()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  if new.starts_at is distinct from old.starts_at then
    new.reminder_sent := false;
  end if;
  return new;
end $$;
create trigger plans_touch
  before update on plans
  for each row execute function touch_plan();

-- ---------- Fonctions utilitaires ----------

-- L'utilisateur connecté fait-il partie du groupe ?
create or replace function is_member(g uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from group_members where group_id = g and user_id = auth.uid());
$$;

-- L'utilisateur connecté fait-il partie du groupe de ce plan ?
create or replace function can_see_plan(p uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from plans pl
    join group_members gm on gm.group_id = pl.group_id
    where pl.id = p and gm.user_id = auth.uid()
  );
$$;

-- Créer un groupe et en devenir membre
create or replace function create_group(group_name text)
returns groups language plpgsql security definer set search_path = public as $$
declare g groups;
begin
  insert into groups (name, created_by) values (group_name, auth.uid()) returning * into g;
  insert into group_members (group_id, user_id) values (g.id, auth.uid());
  return g;
end $$;

-- Rejoindre un groupe avec son code d'invitation
create or replace function join_group(code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare g uuid;
begin
  select id into g from groups where invite_code = upper(trim(code));
  if g is null then
    raise exception 'Code invalide';
  end if;
  insert into group_members (group_id, user_id) values (g, auth.uid()) on conflict do nothing;
  return g;
end $$;

-- Qui vient vraiment, qui attend : au-delà de max_places, les « oui » sont en attente.
create view plan_roster with (security_invoker = true) as
select r.plan_id,
       r.user_id,
       r.status,
       r.answered_at,
       (r.status = 'oui' and p.max_places is not null and r.arrival > p.max_places) as waitlisted
from (
  select responses.*, row_number() over (partition by plan_id, status order by answered_at) as arrival
  from responses
) r
join plans p on p.id = r.plan_id;

-- ---------- Sécurité : chacun ne voit que ses groupes ----------
alter table profiles           enable row level security;
alter table push_subscriptions enable row level security;
alter table groups             enable row level security;
alter table group_members      enable row level security;
alter table plans              enable row level security;
alter table responses          enable row level security;
alter table plan_items         enable row level security;
alter table availability       enable row level security;
alter table comments           enable row level security;

-- Profils : le mien et ceux des gens de mes groupes
create policy "profils visibles" on profiles for select using (
  id = auth.uid() or exists (
    select 1 from group_members a
    join group_members b on a.group_id = b.group_id
    where a.user_id = auth.uid() and b.user_id = profiles.id
  )
);
create policy "je crée mon profil"    on profiles for insert with check (id = auth.uid());
create policy "je modifie mon profil" on profiles for update using (id = auth.uid());

-- Abonnements aux notifs : seulement les miens
create policy "mes abonnements"       on push_subscriptions for select using (user_id = auth.uid());
create policy "je m'abonne"           on push_subscriptions for insert with check (user_id = auth.uid());
create policy "je me désabonne"       on push_subscriptions for delete using (user_id = auth.uid());

-- Groupes et membres
create policy "mes groupes"           on groups        for select using (is_member(id));
create policy "membres visibles"      on group_members for select using (is_member(group_id));
create policy "je quitte un groupe"   on group_members for delete using (user_id = auth.uid());

-- Plans
create policy "plans visibles"        on plans for select using (is_member(group_id));
create policy "je propose"            on plans for insert with check (is_member(group_id) and created_by = auth.uid());
create policy "je modifie mes plans"  on plans for update using (created_by = auth.uid());
create policy "j'annule mes plans"    on plans for delete using (created_by = auth.uid());

-- Réponses
create policy "réponses visibles"     on responses for select using (can_see_plan(plan_id));
create policy "je réponds"            on responses for insert with check (user_id = auth.uid() and can_see_plan(plan_id));
create policy "je change ma réponse"  on responses for update using (user_id = auth.uid());

-- Qui ramène quoi
create policy "trucs visibles"        on plan_items for select using (can_see_plan(plan_id));
create policy "j'ajoute un truc"      on plan_items for insert with check (created_by = auth.uid() and can_see_plan(plan_id));
create policy "je prends ou rends un truc" on plan_items for update
  using (can_see_plan(plan_id) and (claimed_by is null or claimed_by = auth.uid()))
  with check (claimed_by is null or claimed_by = auth.uid());
create policy "je retire un truc"     on plan_items for delete using (
  created_by = auth.uid() or exists (select 1 from plans p where p.id = plan_id and p.created_by = auth.uid())
);

-- Dispo ce soir
create policy "dispos visibles"       on availability for select using (is_member(group_id));
create policy "je me dis dispo"       on availability for insert with check (user_id = auth.uid() and is_member(group_id));
create policy "je prolonge ma dispo"  on availability for update using (user_id = auth.uid());
create policy "je ne suis plus dispo" on availability for delete using (user_id = auth.uid());

-- Commentaires
create policy "commentaires visibles" on comments for select using (can_see_plan(plan_id));
create policy "je commente"           on comments for insert with check (user_id = auth.uid() and can_see_plan(plan_id));
create policy "je supprime mes commentaires" on comments for delete using (user_id = auth.uid());

-- ---------- Temps réel (la liste des participants se met à jour en direct) ----------
alter publication supabase_realtime add table plans, responses, plan_items, availability, comments;

-- ---------- Photos de profil ----------
insert into storage.buckets (id, name, public)
values ('avatars', 'avatars', true)
on conflict do nothing;

create policy "j'upload ma photo" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "je remplace ma photo" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- Notifications (à brancher ensuite) ----------
-- 1. Une Edge Function « notify » envoie les notifs (Web Push et/ou Expo)
--    aux membres du groupe, en respectant notif_posee / notif_sortie / dnd.
-- 2. Des Database Webhooks l'appellent à chaque INSERT sur plans, responses,
--    plan_items et comments (et UPDATE sur plans pour « plan modifié »).
-- 3. Une tâche planifiée (pg_cron, toutes les 5 min) envoie les rappels :
--    plans qui commencent dans moins d'une heure et reminder_sent = false.

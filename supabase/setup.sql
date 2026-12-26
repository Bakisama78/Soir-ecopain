-- =====================================================================
--  Ce soir ? · réglages propres au projet Supabase (à lancer après schema.sql)
--  Sur un autre projet : remplace l'adresse ci-dessous par la tienne.
-- =====================================================================

-- Adresse des fonctions serveur (join, notify, rsvp)
insert into public.app_config (key, value)
values ('functions_url', 'https://cqhtvroqqzxfsdxbirth.supabase.co/functions/v1')
on conflict (key) do update set value = excluded.value;

-- Secrets générés directement dans la base : ils n'apparaissent nulle part ailleurs.
-- (Les clés des notifications sont créées par la fonction « notify » au premier envoi.)
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'cesoir_notify_secret')
where not exists (select 1 from vault.secrets where name = 'cesoir_notify_secret');

select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'cesoir_rsvp_secret')
where not exists (select 1 from vault.secrets where name = 'cesoir_rsvp_secret');

-- Tâches planifiées : rappels 1 h avant (toutes les 5 min) et ménage (chaque nuit)
select cron.schedule('cesoir-rappels', '*/5 * * * *', $$select private.send_due_reminders()$$);
select cron.schedule('cesoir-menage', '17 4 * * *', $$select private.cleanup()$$);

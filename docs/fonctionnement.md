# Comment marche « Ce soir ? »

Une page pour s'y retrouver plus tard : ce qui tourne où, et comment c'est protégé.

## Vue d'ensemble

```
 Téléphone (l'app, publiée par GitHub Pages)
   │  lit et écrit les données, reçoit les changements en direct
   ▼
 Supabase, projet « Ce soir » (Paris)
   ├─ Base Postgres : bandes, plans, réponses, discussion…
   ├─ Comptes (sans e-mail ni mot de passe à retenir)
   ├─ Temps réel : chaque changement est poussé aux téléphones de la bande
   ├─ Fonctions serveur : join (inscription), notify (envoi des notifs), rsvp (réponse depuis la notif)
   └─ Tâches planifiées : rappels 1 h avant (toutes les 5 min), ménage (chaque nuit)
   │
   ▼
 Services de notification (Google, Apple, Mozilla) → la notif arrive sur le téléphone
```

## Les données

| Table | Contenu |
| --- | --- |
| `profiles` | Prénom, emoji ou photo, fuseau horaire, réglages des notifs |
| `groups`, `group_members` | Les bandes, leur code d'invitation, qui en fait partie |
| `plans` | Les plans : type, titre, date, lieu, places, mot, annulation |
| `responses` | Je viens / peut-être / pas dispo, avec l'heure de réponse (elle sert à la liste d'attente) |
| `plan_items` | Qui ramène quoi |
| `availability` | « Dispo ce soir », jusqu'à 5 h du matin |
| `comments` | La discussion de chaque plan, et les notes automatiques (« Sam a modifié le plan… ») |
| `push_subscriptions` | Les téléphones abonnés aux notifs (10 au maximum par personne) |
| `app_config` | L'adresse des fonctions serveur et la clé publique des notifs |

L'app affiche les plans à venir et ceux des dernières heures. Les anciens plans restent dans la base (ils serviront peut-être un jour aux « souvenirs »). Chaque nuit, une tâche efface les « dispo » expirés, les compteurs anti-abus et les bandes devenues vides.

## Les comptes : la « clé de connexion »

À l'inscription, la fonction `join` crée un compte avec un identifiant et un mot de passe tirés au hasard. Le téléphone les garde. Personne n'a d'e-mail à donner ni de mot de passe à retenir.

Pour ouvrir le compte ailleurs, l'app fabrique un lien `…/#cle=…`. La partie après `#` n'est jamais envoyée à GitHub : elle reste dans le navigateur. La clé est retirée de la barre d'adresse dès que l'app l'a lue.

À l'inscription, un prénom déjà pris dans la bande est refusé : ça évite les confusions entre deux « Sam ».

## La sécurité

- **Règles d'accès sur chaque table** (Row Level Security) : on ne voit que ses bandes et leurs plans. On ne peut modifier que ses propres plans, réponses et messages.
- **La clé dans `js/config.js` est publique par nature.** Elle permet seulement de parler au serveur, qui applique les règles d'accès. Les clés secrètes restent dans le coffre-fort de Supabase (Vault) et dans les fonctions serveur.
- **Limites contre les abus** : nombre d'inscriptions par réseau, codes d'invitation faux (20 par heure), création de bandes (10 par jour).
- **Réponse depuis la notif** : chaque invitation contient un jeton signé, valable pour une seule personne et un seul plan. La fonction `rsvp` vérifie ce jeton.

## Les notifications

1. Quand un plan est créé, modifié ou annulé, ou qu'une réponse ou un message arrive, la base appelle la fonction `notify`.
2. `notify` choisit qui prévenir : selon les réglages de chacun, le mode ne pas déranger, et sans jamais se prévenir soi-même.
3. Elle chiffre le message et l'envoie au service de notification du téléphone. C'est le standard Web Push, avec des clés « VAPID » créées automatiquement au premier envoi et gardées dans le Vault.
4. Sur le téléphone, le service worker (`sw.js`) affiche la notif. Sur Android et sur ordinateur, si l'app est ouverte devant toi, une bannière s'affiche dans l'app à la place.
5. « Je viens » et « Peut-être » dans la notif envoient la réponse à `rsvp`, sans ouvrir l'app.

Les rappels 1 h avant partent d'une tâche planifiée qui tourne toutes les 5 minutes.

## Les fonctions serveur

| Fonction | Rôle |
| --- | --- |
| `join` | Inscription (nouvelle bande ou code d'invitation), aperçu d'une invitation, suppression de compte |
| `notify` | Envoi des notifications (appelée uniquement par la base, avec un secret) |
| `rsvp` | Réponse depuis la notification |
| `push-sink` | Ancienne fonction de test, désactivée. Elle peut être supprimée depuis le tableau de bord Supabase. |

Elles sont déployées avec l'option « Verify JWT » désactivée, car elles vérifient elles-mêmes qui les appelle.

## Tout réinstaller sur un nouveau projet Supabase

1. Dans l'éditeur SQL de Supabase : lancer `supabase/schema.sql`, puis `supabase/setup.sql` (en y remplaçant l'adresse du projet).
2. Déployer les trois fonctions, avec la CLI Supabase par exemple :

   ```bash
   supabase functions deploy join --no-verify-jwt
   supabase functions deploy notify --no-verify-jwt
   supabase functions deploy rsvp --no-verify-jwt
   ```

3. Mettre l'adresse du projet et sa clé publique (« publishable key ») dans `js/config.js`.

## Tester

L'app a été testée à plusieurs dans de vrais navigateurs, sur le vrai serveur :

- inscription par lien d'invitation et prénom déjà pris ;
- plan partagé en direct, places limitées, liste d'attente et place qui se libère ;
- qui ramène quoi, discussion, dispo ce soir, modification et annulation ;
- clé de connexion sur un 2e appareil, réglages, plusieurs bandes, mode hors ligne ;
- notifications : envoi accepté par le service de Google, affichage par le service worker, réponse depuis la notif ;
- suppression de compte.

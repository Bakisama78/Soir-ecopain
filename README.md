# Ce soir ? 🌙

L'app pour proposer des soirées entre potes. Tu lances un plan en 10 secondes, tes potes reçoivent une notif et répondent en un tap : **je viens**, **peut-être** ou **pas dispo**. Fini les « qui est chaud ce soir ? » noyés dans le groupe WhatsApp.

👉 **L'app : https://bakisama78.github.io/Soir-ecopain/**

👀 Envie de voir avant de lancer ta bande ? La démo, avec des potes simulés : https://bakisama78.github.io/Soir-ecopain/demo/

## Démarrer avec ta bande

1. Ouvre le lien sur ton téléphone, touche **« Je crée ma bande »**, mets ton prénom et le nom de la bande.
2. Touche **« Inviter mes potes »** et envoie le lien dans votre groupe WhatsApp (une dernière fois 😄).
3. Chaque pote ouvre le lien et met son prénom : il est dans la bande. Pas d'e-mail, pas de mot de passe.
4. Chacun installe l'app et active les notifs (voir juste en dessous).
5. **« + Proposer un plan »** : tout le monde reçoit une notif et répond en un tap, même sans ouvrir l'app.

## Installer l'app et recevoir les notifs

- **Android (Chrome)** : bouton « Installer l'app » dans l'app, ou menu ⋮ puis « Installer l'application ». Ensuite, « Activer les notifs ».
- **iPhone (Safari, iOS 16.4 ou plus récent)** : bouton Partager, puis « Sur l'écran d'accueil ». Ouvre ensuite Ce soir ? depuis la nouvelle icône et active les notifs. Sur iPhone, les notifs ne marchent que dans l'app installée.
- **Ordinateur (Chrome, Edge, Firefox)** : les notifs marchent directement dans le navigateur.

## Ton compte : la clé de connexion

Pas d'e-mail ni de mot de passe : ton compte est gardé sur ton téléphone. Pour l'ouvrir sur un autre appareil, ou le retrouver si tu changes de téléphone : **Réglages → « Ta clé de connexion » → « M'envoyer le lien »**, et garde ce lien (dans tes mails ou tes notes). Ne le donne à personne : il ouvre ton compte.

## Ce que fait l'app

- **Deux types de plans** : 🛋️ soirée posée (chez quelqu'un) ou 🍻 sortie (bar, resto, ciné…).
- **Réponse en un tap** : depuis la notification, depuis l'accueil ou depuis le détail du plan.
- **En direct** : les réponses, la discussion et les nouveaux plans s'affichent tout de suite chez tout le monde.
- **Dispo ce soir** : tu montres que tu es partant·e sans avoir à organiser toi-même.
- **Qui ramène quoi** : une liste partagée où chacun choisit ce qu'il apporte.
- **Places limitées et liste d'attente** : si quelqu'un se désiste, le suivant passe devant et il est prévenu.
- **Rappel 1 h avant** pour les plans où tu as dit « je viens ».
- **Modifier ou annuler un plan** : les potes sont prévenus de ce qui a changé.
- **Discussion** sous chaque plan.
- **Plusieurs bandes** : potes du taf, potes d'enfance, colocs… chacune avec son lien d'invitation.
- **Agenda** (Google Agenda ou fichier .ics) et **partage** d'un plan vers WhatsApp.
- **Réglages** : couper les soirées posées ou les sorties, rappels, ne pas déranger, photo de profil.
- **Installable et utilisable hors connexion**, sans passer par un store.

## Comment ça marche, en bref

- **L'app** : des fichiers simples publiés gratuitement par GitHub Pages.
- **Le serveur** : un projet Supabase gratuit (hébergé à Paris), qui garde les bandes, les plans et les réponses, et qui envoie les notifications.
- **Les notifications** : le standard du web (Web Push), le même que celui des grands sites. Pas besoin de store.
- **La sécurité** : chacun ne voit que les bandes dont il fait partie. Les clés secrètes restent sur le serveur.

Les détails sont dans [`docs/fonctionnement.md`](docs/fonctionnement.md).

**Bon à savoir** : avec l'offre gratuite, Supabase peut mettre le serveur en pause si personne n'utilise l'app pendant une semaine. Il suffit alors de le relancer depuis le tableau de bord Supabase (bouton « Restore project »).

## Organisation des fichiers

| Fichier | Rôle |
| --- | --- |
| `index.html` | La page de l'app (avec une présentation sur ordinateur) |
| `css/app.css` | Le style (mode sombre, couleurs ambre et rose) |
| `js/app.js` | L'app : écrans, comptes, plans, temps réel, notifications |
| `js/config.js` | L'adresse du serveur Supabase et sa clé publique |
| `js/vendor/supabase.js` | La librairie officielle de Supabase, copiée ici pour ne dépendre d'aucun autre site |
| `sw.js` | Service worker : hors connexion, réception des notifs, réponse depuis la notif |
| `manifest.webmanifest` | Nom, icônes et couleurs de l'app installée |
| `icons/` | Icônes de l'app et image d'aperçu du lien |
| `demo/` | La démo d'origine, avec des potes simulés |
| `supabase/schema.sql` | La base de données : tables, règles d'accès, déclencheurs des notifs |
| `supabase/setup.sql` | Les réglages propres au projet : adresse des fonctions, tâches planifiées |
| `supabase/functions/` | Les fonctions serveur : inscription, envoi des notifs, réponse depuis la notif |
| `docs/fonctionnement.md` | Comment tout ça marche, pour s'y retrouver plus tard |

## Et après ?

Quelques idées, par ordre de priorité :

1. **Sondage de date** : « vendredi ou samedi ? », chacun vote, l'orga valide.
2. **Plans récurrents** : « tous les jeudis : foot puis bière ».
3. **Notif « dispo ce soir »** : être prévenu quand des potes se disent dispo (au choix, pour ne pas spammer).
4. **Souvenirs** : photos de la soirée et petites stats (« le plus motivé du mois »).
5. **Version App Store / Play Store** avec Expo, si un jour l'app sort du cercle de potes.

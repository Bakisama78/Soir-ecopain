# Ce soir ? 🌙

L'app pour proposer des soirées entre potes. Tu lances un plan en 10 secondes, tes potes reçoivent une notif et répondent en un tap : **je viens**, **peut-être** ou **pas dispo**. Fini les « qui est chaud ce soir ? » noyés dans le groupe WhatsApp.

👉 **Démo : https://bakisama78.github.io/Soir-ecopain/**

> C'est une démo : les potes sont simulés et tout reste sur ton téléphone. Rien n'est envoyé à un serveur.

## Tester en une minute

1. Ouvre le lien sur ton téléphone, mets ton prénom, puis touche « Rejoindre la bande ».
2. Quelques secondes plus tard, une invitation arrive : réponds directement dans la notif.
3. Touche « + Proposer un plan » : tes potes répondent un par un, avec une notif à chaque réponse.
4. Active « Dispo ce soir » et attends quelques secondes.
5. Essaie « Raclette chez Julie », qui est complète : tu passes en liste d'attente… puis une place se libère.

**L'installer comme une vraie app (sans store) :**

- **Android, avec Chrome** : bouton « Installer l'app » dans la démo, ou menu ⋮ puis « Installer l'application ».
- **iPhone, avec Safari** : bouton Partager, puis « Sur l'écran d'accueil ».

## Ce que fait la démo

- **Réponse en un tap** : depuis la notification, depuis l'accueil ou depuis le détail du plan.
- **Dispo ce soir** : tu montres que tu es partant sans avoir à organiser toi-même.
- **Qui ramène quoi** : une liste partagée où chacun choisit ce qu'il apporte.
- **Liste d'attente** : quand les places sont limitées, tu passes automatiquement dès qu'une place se libère.
- **Rappel 1 h avant** : pour les plans où tu as dit « je viens ».
- **Agenda** : ajout dans Google Agenda ou fichier .ics (iPhone, Outlook).
- **Inviter quelqu'un** : partage d'un plan vers WhatsApp ou une autre app.
- **Modifier ou annuler un plan** : les potes voient ce qui a changé.
- **Vraies notifications** quand l'app est en arrière-plan : Android, ordinateur, et iPhone si l'app est installée sur l'écran d'accueil.
- **Installable et utilisable hors connexion** : une icône sur l'écran d'accueil, sans passer par un store.
- **Réglages** : couper les soirées posées ou les sorties, rappels, mode ne pas déranger, photo de profil.

## Organisation des fichiers

| Fichier | Rôle |
| --- | --- |
| `index.html` | La page : présentation sur ordinateur et cadre de l'app |
| `css/app.css` | Le style (mode sombre, couleurs ambre et rose) |
| `js/app.js` | Toute la logique de la démo et les potes simulés |
| `sw.js` | Service worker : hors connexion et clics sur les notifications |
| `manifest.webmanifest` | Nom, icônes et couleurs de l'app installée |
| `icons/` | Icônes de l'app et image d'aperçu du lien |
| `supabase/schema.sql` | La base de données de la future vraie version |
| `docs/prompt-vraie-app.md` | Le prompt pour construire la vraie version |

Pas d'outil à installer ni d'étape de compilation : ce sont des fichiers statiques, publiés tels quels par GitHub Pages.

## Et après ?

Par ordre de priorité :

1. **Rendre l'app réelle** : brancher Supabase (gratuit pour un petit groupe) pour avoir de vrais comptes, des plans partagés en direct et de vraies notifications push. On garde le même lien et on évite les stores. La base est prête dans `supabase/schema.sql`.
2. **Sondage de date** : « vendredi ou samedi ? », chacun vote, l'orga valide.
3. **Plusieurs groupes** : potes du taf, potes d'enfance, colocs…
4. **Plans récurrents** : « tous les jeudis : foot puis bière ».
5. **Souvenirs** : photos de la soirée et petites stats (« le plus motivé du mois »).
6. **Version App Store / Play Store** avec Expo, si un jour l'app sort du cercle de potes.

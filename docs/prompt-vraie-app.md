# Prompt : construire la vraie version de « Ce soir ? »

À donner à Claude Code (ou un autre assistant de code), ouvert sur ce dépôt.

---

Agis comme un développeur senior et chef de produit. Ce dépôt contient la démo de « Ce soir ? », une web app installable (PWA) pour proposer des soirées entre potes. Les potes y sont simulés et les données restent dans le navigateur. Je veux la vraie version, utilisée par mon groupe d'amis (10 à 30 personnes). Je ne suis pas développeur : tu fais tout le code, et tu m'expliques simplement ce que je dois faire moi-même (créer un compte, cliquer quelque part, coller une clé).

## Ce qu'on garde
- Le design, les textes et les écrans de la démo (`index.html`, `css/app.css`, `js/app.js`).
- L'hébergement gratuit sur GitHub Pages et l'installation sur l'écran d'accueil, sans store.
- Toutes les fonctions de la démo : réponse en un tap (y compris depuis la notification), « Dispo ce soir », « Qui ramène quoi », liste d'attente, rappel 1 h avant, agenda, partage, modification et annulation d'un plan, réglages des notifications.

## Ce qui change
- **Supabase** remplace le stockage local : connexion par code reçu par e-mail, base Postgres avec le schéma `supabase/schema.sql` tel quel, temps réel pour les réponses et la discussion, stockage des photos de profil.
- **Vraies notifications push (Web Push)** : abonnement enregistré dans `push_subscriptions`, envoi par une Supabase Edge Function `notify` déclenchée par des Database Webhooks, rappels par une tâche planifiée. Les boutons « Je viens / Peut-être » de la notification doivent enregistrer la réponse sans ouvrir l'app.
- Les potes simulés disparaissent. À la place, un vrai groupe qu'on rejoint avec un code ou un lien d'invitation.

## Contraintes
- Pas de framework lourd ni d'étape de compilation obligatoire : la librairie `supabase-js` peut être chargée depuis un CDN.
- Seule la clé publique (anon) de Supabase va dans le code. La clé secrète reste dans les secrets des Edge Functions.
- Tout doit rester gratuit pour un petit groupe.
- Gérer les cas réels : pas de réseau, double tap, plan complet, plan annulé, notification reçue alors que l'app est ouverte.

## Méthode
1. Explique-moi en quelques lignes l'architecture et ce que je dois créer (projet Supabase, clés).
2. Avance par étapes testables. À la fin de chacune, dis-moi quoi tester sur mon téléphone.
   - A : connexion, profil, rejoindre un groupe
   - B : plans, réponses, liste d'attente, temps réel
   - C : qui ramène quoi, dispo ce soir, discussion
   - D : notifications push et rappels
   - E : invitations et finitions
3. Termine par un guide pour inviter mes potes : lien, installation sur Android et iPhone, activation des notifications.

Commence par l'étape A.

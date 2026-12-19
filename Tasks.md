# Sakutina — feuille de route

> Document de pilotage vivant. Seule la phase en cours est détaillée ; les phases suivantes tiennent en une ligne et seront détaillées quand elles démarrent.

## Vision

Bot Discord **multi-serveur** (né sur Uwu Server, `1317931106993180763`) avec un panneau web d'administration. Il rend la communauté plus sûre et plus engageante et donne aux administrateurs une lecture fiable de l'activité.

## Décisions confirmées

| Sujet | Décision |
| --- | --- |
| Périmètre | **Multi-serveur Discord** (2026-11-05, remplace le mono-serveur du 2026-11-04). Invitation ouverte à tous ; accès au panneau d'un serveur pour son propriétaire et les membres ayant Administrateur ou « Gérer le serveur » (synchronisés par le bot), plus les ajouts manuels de `panel_admin`. Réglages par serveur dans `guild_settings`. |
| Hébergement | Bot + API : Render (`https://sakutina.isweat.xyz`, `GET /api/v1/health`). Panneau : Vercel (`https://panel.sakutina.isweat.xyz`). |
| Stockage | **PostgreSQL (Supabase) uniquement.** Redis, Cloudflare R2 et le temps réel Supabase sont reportés jusqu'à un besoin mesuré. |
| Données | Contenu des messages lu pour la modération mais **jamais écrit en base** (seule exception, 2026-12-04 : le journal de messages, copie en mémoire du processus, opt-in par serveur, 24 h au plus) ; suivi par membre de compteurs seulement (messages, caractères, réponses, pièces jointes, mentions, réactions, vocal par salon, arrivées/départs, invitations) + agrégat horaire anonyme + fiche de dates ; présence (statut, jeux) **uniquement si `TRACK_PRESENCE`**, voir Phaéthon ; conservation **30 jours** (fiche : 30 jours après le départ) ; consultation des données des autres réservée aux Owner et Administrateurs ; `/me forget` efface les données d'un membre à sa demande. Élargi le 2026-11-04 : le MVP excluait réactions, médias, réponses et profilage. |
| Phaéthon | **Profilage complet** (2026-11-05) : relations entre membres (réponses, mentions, réactions, vocal commun), rythme horaire par membre, historique d'identité (pseudo, nom, avatar, rôles, boost, timeout), présence et activités Discord (option `TRACK_PRESENCE`), dossier `/phaethon profile`, recherche `/phaethon search`, comparaison `/phaethon compare`, alertes dans `ALERT_CHANNEL_ID`. **Jamais de contenu de message conservé.** Détail 30 jours, **résumé mensuel durable** par membre (supprimé 30 jours après le départ). `/me forget` reste ouvert à tous et efface aussi ces données. Toute consultation admin est journalisée. |
| Rust (`napi-rs`) | **Réintégré** (2026-11-04) pour un cas réel : le rendu des images (cartes de profil `/me card`, designs de l'éditeur d'embeds), dans `packages/native`. Tout nouveau calcul natif doit aussi viser du travail CPU réel ; le contenu et les règles restent en TypeScript. |
| Licence | Privé, publication ultérieure sous GPL. |

Quotas gratuits à revalider avant mise en production : Supabase (500 Mo de base, projets mis en pause après une semaine d'inactivité), Vercel Hobby (usage non commercial). Alerte à 70 % de la taille de base.

## Phase en cours — MVP

Objectif : santé, audit, compteurs d'activité, puis économie de base, sur Uwu Server.

### Fait

28 éléments terminés, rangés dans [docs/roadmap-archive.md](docs/roadmap-archive.md) (monorepo, base, économie, boutique, casino, Phaéthon, anti-raid, panneau, outils…).

### Reste à faire

- [ ] **Déploiement continu** : suivre « Déploiement continu » du README (Blueprint `render.yaml`, projet Vercel avec racine `apps/panel`, règle de protection de `main` exigeant `bot`, `native`, `docker`, `panel` et `tools`).
- [ ] **Brancher la base** : créer le projet Supabase, renseigner `DATABASE_URL` sur Render, vérifier la reprise après pause.
- [ ] Définir `ADMIN_ROLE_IDS` / `MODERATOR_ROLE_IDS` sur Uwu Server.
- [ ] Publier les nouvelles commandes (6 commandes de premier niveau, 31 sous-commandes ; la publication remplace les anciennes commandes) et activer l'intention Discord « Guild Message Reactions » si besoin (non privilégiée).
- [ ] Valider sur Render le build Docker de l'addon Rust (non testé localement) puis `/me card` en réel.
- [ ] **Phaéthon** : définir `ALERT_CHANNEL_ID` ; pour la présence et les jeux, activer l'intention privilégiée « Presence » dans le portail développeur Discord **avant** de mettre `TRACK_PRESENCE=true` (sinon la connexion est refusée).
- [ ] Économie : régler les montants (`/economy work` : 50–150 toutes les heures, plafond de solde 10¹²) ; afficher soldes et historique dans le panneau.
- [ ] **Après le déploiement du bot** (la migration 0007 s'applique au démarrage) : `INSERT INTO panel_admin …` pour chaque administrateur (voir README), variables Vercel, test réel de la connexion.
- [ ] Panneau : faire remplir `panel_admin` par le bot (propriétaire, `Administrator`, `ADMIN_ROLE_IDS`) au lieu d'un `INSERT` manuel.
- [ ] Panneau : **noms des membres**. La base ne stocke que des identifiants ; il faut un annuaire (nom, pseudo, avatar) tenu par le bot, nécessaire à Moderation, Phaethon, Profiling et au dashboard (lignes « Muted …4457 »).
- [ ] Panneau, pages encore à brancher : fonctions `panel_*` pour Moderation (avertissements, audit), Balance (comptes, grand livre), Profiling ; table de réglages lue par le bot (modules, bascules) ; Anti-Raid et casino restent à construire ; table de commandes pour les actions (bannir…).
- [ ] Étendre `/api/v1/health` à l'état de la base.

Critères de sortie : un administrateur voit l'état du bot et l'activité du serveur dans le panneau, modère avec traçabilité, et l'économie de base fonctionne sans perte de données au redémarrage.

## Phases suivantes (non détaillées)

1. **Anti-raid et lockdown réversible** : fait (voir Phase 1). Reste à régler les seuils en production.
2. **Profilage et inactivité** : fait avec Phaéthon et la page Profiling du panneau ; reste l'export administrateur limité.
3. **Économie complète** : transferts, classement, casino, anti-triche explicable avec revue humaine (aucune sanction Discord possible).
4. **Communauté** : onboarding, cartes de bienvenue, salons vocaux temporaires, giveaways (fait en 0.35.0 avec anniversaires, starboard et messages épinglés). Interactions sociales : fait (`/interact`, `/marry`, GIF et page Social du panneau).
5. **Intégrations** : osu!, Geometry Dash.
6. **Production** : sauvegardes, alertes, modes dégradés, tests de charge, runbooks.

## Journal des décisions

| Date | Décision | Impact |
| --- | --- | --- |
| 2026-11-02 | Hébergement, serveur pilote, politique de données (30 jours) et MVP définis. | Cadre le périmètre. |
| 2026-11-02 | Panneau déplacé dans `apps/panel` ; build Webpack (Turbopack échoue localement dans son worker CSS). | Build Vercel déterministe. |
| 2026-11-04 | Diagnostic d'architecture : mono-serveur, PostgreSQL seul, suppression des interfaces et paquets sans appelant, Rust sorti du workspace, registre de commandes unique, permissions par rôle. | Structure réduite à ce qui est utilisé. |
| 2026-11-05 | Phaéthon : profilage complet sans contenu de message ; présence derrière `TRACK_PRESENCE` ; résumé mensuel durable ; `/me forget` efface tout, relations comprises. | Élargit le suivi (réactions, médias… → relations, présence, identité). |
| 2026-11-05 | Commandes rangées en sections : `/economy`, `/me`, `/info`, `/server`, `/phaethon` (sous-commandes, rôle par sous-commande, scission automatique à 25 : `/casino`, `/casino2`). | Passe de 22 commandes à 5 dans la barre Discord ; aucune fonctionnalité retirée. |
| 2026-11-05 | Trésor du serveur : la taxe des paiements et les mises du casino y vont au lieu de disparaître ; un administrateur verse une somme à un membre depuis la page Balance (journalisé avec son nom). Le trésor paie les gains du casino dans la limite de son solde. | La taxe a un but ; la masse monétaire reste explicable (circulation + trésor). |
| 2026-11-05 | Intérêts de la banque, payés par le trésor et non créés : seule la banque restée 24 h rapporte, plafonnée à 100 000 par membre, au plus 25 % du trésor par jour, versés au portefeuille, une fois par jour et par serveur. Désactivés par défaut. | Un taux de 0 à 5 % par jour réglable depuis le panneau sans pouvoir gonfler la masse monétaire. |
| 2026-11-05 | Panneau : lecture directe de la base avec la session de l'admin, via des fonctions `panel_*` ; le bot écrit toutes les 60 s comme avant. Pas d'API REST. Volume (500 Mo) à optimiser seulement s'il pose problème. | Pas de secret de base côté Vercel ; autorisation dans la base ; actions Discord via une future table de commandes. |
| 2026-11-05 | Outils internes : générateurs plutôt que copier-coller, inventaire généré et vérifié par la CI, pile locale sur les vraies migrations, garde-fous en tests. Fiches pas à pas dans `docs/playbooks/` (tout LLM ou développeur) ; réglages propres à un outil d'agent non versionnés. | Ajouter une fonctionnalité devient un geste outillé et vérifié ; le panneau est enfin contrôlé par la CI. |
| 2026-11-06 | Économie en circuit fermé (SB-CLE) : plus aucune création d'argent hors dotation de lancement et dotation d'arrivée ; salaires = budget quotidien de la réserve partagé entre les actifs ; casino à compte propre (jackpot séparé, mise couverte, perte maximale du jour) ; action Casino au cours = compte du casino ÷ actions, `/market` ; impôt sur la fortune et dividendes le dimanche ; `/me forget` rend le solde à la réserve et efface l'économie. Page Market du panneau. | Revue SB-CLE validée : budget journalier au lieu de 0,05 % par réclamation, cours non manipulable. Les taux par défaut sont à confirmer en production. |
| 2026-11-05 | Modération de base (`/mod`) : journal d'audit pour chaque action, avertissements conservés un an hors du périmètre de `/me forget`. | Les sanctions restent traçables au-delà des 30 jours de l'audit grâce aux avertissements. |
| 2026-11-06 | Phaéthon : le score de risque est calculé en SQL à la lecture (`phaethon_risk`), pas écrit par le bot : toujours à jour, aucune table de plus, seuils explicables dans la migration. Les bannissements du panneau passent par la file `moderation_command` existante. | Le panneau Phaethon est branché ; le bot n'a qu'à exécuter la demande de bannissement. |
| 2026-12-04 | Casino : trois jeux de plus (`/casino dice`, `wheel`, `plinko`, migration 0030), tous à issue immédiate via `settle`, rendement < 100 % (97 %, 95 %, 96,2–96,6 %), `WORST_NET` propre à chaque jeu pour borner la mise ; réglables dans le panneau comme les quatre autres. | Respecte le circuit fermé : le compte du casino paie, aucune création d'argent. |
| 2026-12-04 | Événements aléatoires : les pièces gagnées viennent du budget des salaires du jour (jamais créées), l'XP est un simple score par serveur sans valeur monétaire ; l'état d'un événement reste en mémoire (rien d'écrit avant le gain). | Entretient l'activité sans toucher au circuit fermé. |
| 2026-12-04 | Action Nasdaq : cours réel (QQQ, 1 pièce = 1 $), serveur en contrepartie via la réserve ; 50 actions par membre, vente plafonnée à 2 % de la réserve, plus aucun échange si le cours a plus de 15 min. | Un cours réel peut s'éloigner du circuit fermé : les plafonds bornent ce que la réserve peut devoir, sans jamais créer de pièces. |
| 2026-12-10 | Progression, lot 1 : XP automatique (messages, vocal, réactions) avec délai, gain dégressif et plafond du jour ; chaque niveau paie une part de la réserve (points de base, bornée) sur un budget du jour dédié ; chronologie complète d'un membre pour les administrateurs ; coupée par défaut, effacée par `/me forget`. | Niveaux et récompenses sans créer de pièces ; les succès, quêtes et métiers réutilisent `payCoins` et `progress_event`. |
| 2026-12-10 | Progression, lot 2 : 33 succès (certains secrets) sur des compteurs par membre, avec XP et pièces de la réserve dans le budget du jour, pourcentage d'acquisition par serveur, `/me achievements`, annonce dans un salon choisi, côté Utilisateur du panneau lab (`panel_my_*`). | Les quêtes et métiers réutilisent le même mécanisme de compteurs et de catalogue. |
| 2026-12-10 | Progression, lot 3 : quêtes solo (3 du jour, 3 de la semaine, fuseau du serveur) payées par la réserve dans le budget du jour ; quête communautaire hebdomadaire qui fait entrer de l'argent dans la réserve (`community`), plafonnée en points de base de la masse monétaire sur 7 jours. | Seule création d'argent après la dotation d'arrivée : le circuit reste fermé, la masse monétaire croît lentement et reste mesurable. |
| 2026-12-10 | Progression, lot 4 : 5 métiers de 20 niveaux (défis chiffrés longs), un seul actif à la fois avec délai de changement, progression gardée par métier, récompenses payées par la réserve dans le budget du jour, indépendants de l'XP du serveur. | Les défis se mesurent sur les compteurs déjà tenus ; aucune pièce créée. |
| 2026-12-10 | Progression, lot 5 : journal des nouveautés — notes écrites dans le dépôt, annonce unique par serveur et par version dans un salon choisi depuis le panneau (version courante seulement à la première activation), `/bot changelog` paginé et page du panneau. | Réservation avant envoi : jamais deux annonces de la même version. |
| 2026-12-10 | Progression, lot 6 : audit de l'action Nasdaq contre le circuit fermé, avec simulation de stress (`apps/bot/test/domain/economy/nasdaq-stress.test.ts`). **Aucun changement de code.** Conclusion : le principe n'est pas contredit (masse monétaire = pièces détenues dans tous les scénarios, hausse comme baisse). Risque réel : le plafond de 2 % s'applique à chaque vente, pas au cumul ; 20 membres à 50 actions après +30 % vident la réserve de 887 880 à 130 340 en vendant une action à la fois (+100 % : 58 656), alors qu'en ordres de 50 aucune vente ne passe. Pistes proposées (à décider) : plafond cumulé sur 24 h glissantes en % de la réserve, plafond d'actions lié à la taille de la réserve, plancher de réserve protégeant salaires et récompenses. | La réserve finance salaires, intérêts, niveaux, quêtes et métiers : la vider par ventes fractionnées les prive de budget. Le test garde le constat. |
| 2026-12-10 | Correctif 0.13.1 : un redémarrage du bot laissait un défi (ex. « Défi de calcul ») dans le salon sans que la bonne réponse soit prise en compte ; le message de l'événement ouvert est retenu en base (`event_post`) et supprimé au démarrage suivant ; la suppression d'un défi sans réponse se fait à l'échéance exacte et se réessaie si Discord la refuse. | L'événement reste en mémoire (pas d'état de jeu en base) ; seule la trace du message est conservée. |
| 2026-12-10 | CI : un travail `changes` détecte les zones touchées (natif, bot, docker, panneau, outils/inventaire) et saute les autres. | Moins de minutes GitHub Actions et un déploiement plus rapide ; dans le doute (workflow modifié, base illisible) tout est vérifié. |
| 2026-12-19 | Automatisations par serveur (V1) : page « Automation » du panneau (déclencheurs, conditions, actions, attente), moteur pur, exécutions différées en base, plafonds et anti-boucle. | Noyau et un jeu d'actions sûr (message, rôle, journal) ; pas d'action économique ni de sanction. |

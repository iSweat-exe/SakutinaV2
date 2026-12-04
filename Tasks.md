# Sakutina — feuille de route

> Document de pilotage vivant. Seule la phase en cours est détaillée ; les phases suivantes tiennent en une ligne et seront détaillées quand elles démarrent.

## Vision

Bot Discord **multi-serveur** (né sur Uwu Server, `1317931106993180763`) avec un panneau web d'administration. Il rend la communauté plus sûre et plus engageante et donne aux administrateurs une lecture fiable de l'activité.

## Décisions confirmées

| Sujet | Décision |
| --- | --- |
| Périmètre | **Multi-serveur Discord** (2026-11-05, remplace le mono-serveur du 2026-11-04). Invitation ouverte à tous ; accès au panneau d'un serveur pour son propriétaire et les membres ayant Administrateur ou « Gérer le serveur » (synchronisés par le bot), plus les ajouts manuels de `panel_admin`. Réglages par serveur dans `guild_settings`. |
| Hébergement | Bot + API : Render (`https://sakutina.isweat.pro`, `GET /api/v1/health`). Panneau : Vercel (`https://panel.isweat.pro`). |
| Stockage | **PostgreSQL (Supabase) uniquement.** Redis, Cloudflare R2 et le temps réel Supabase sont reportés jusqu'à un besoin mesuré. |
| Données | Contenu des messages lu pour la modération mais **jamais écrit en base** (seule exception, 2026-12-04 : le journal de messages, copie en mémoire du processus, opt-in par serveur, 24 h au plus) ; suivi par membre de compteurs seulement (messages, caractères, réponses, pièces jointes, mentions, réactions, vocal par salon, arrivées/départs, invitations) + agrégat horaire anonyme + fiche de dates ; présence (statut, jeux) **uniquement si `TRACK_PRESENCE`**, voir Phaéthon ; conservation **30 jours** (fiche : 30 jours après le départ) ; consultation des données des autres réservée aux Owner et Administrateurs ; `/me forget` efface les données d'un membre à sa demande. Élargi le 2026-11-04 : le MVP excluait réactions, médias, réponses et profilage. |
| Phaéthon | **Profilage complet** (2026-11-05) : relations entre membres (réponses, mentions, réactions, vocal commun), rythme horaire par membre, historique d'identité (pseudo, nom, avatar, rôles, boost, timeout), présence et activités Discord (option `TRACK_PRESENCE`), dossier `/phaethon profile`, recherche `/phaethon search`, comparaison `/phaethon compare`, alertes dans `ALERT_CHANNEL_ID`. **Jamais de contenu de message conservé.** Détail 30 jours, **résumé mensuel durable** par membre (supprimé 30 jours après le départ). `/me forget` reste ouvert à tous et efface aussi ces données. Toute consultation admin est journalisée. |
| Rust (`napi-rs`) | **Réintégré** (2026-11-04) pour un cas réel : le rendu des cartes de profil (`/me card`), dans `packages/native`. Tout nouveau calcul natif doit aussi viser du travail CPU réel ; le contenu et les règles restent en TypeScript. |
| Licence | Privé, publication ultérieure sous GPL. |

Quotas gratuits à revalider avant mise en production : Supabase (500 Mo de base, projets mis en pause après une semaine d'inactivité), Vercel Hobby (usage non commercial). Alerte à 70 % de la taille de base.

## Phase en cours — MVP

Objectif : santé, audit, compteurs d'activité, puis économie de base, sur Uwu Server.

### Fait

- [x] Monorepo Bun/TypeScript (`apps/bot`, `apps/panel`, `packages/config`), CI minimale (`check` + `test`).
- [x] Endpoints `GET /api/v1/health` et `/api/v1/ready`.
- [x] Commandes `/server health` et `/phaethon activity` (registre unique, contrôle de rôle, textes en français).
- [x] Suivi messages, vocal, arrivées et invitations, avec réhydratation du vocal au démarrage et points de contrôle.
- [x] Persistance PostgreSQL (migrations SQL, RLS activé), purge à 30 jours, arrêt propre avec écriture finale.
- [x] Économie de base : `/economy balance`, `/economy work`, `/economy deposit`, `/economy withdraw`, `/economy history` ; comptes portefeuille/banque, grand livre immuable (trigger SQL), idempotence par interaction, opérations atomiques et sérialisées par compte, délai et plafond.
- [x] Suivi des membres : 11 compteurs, détail par salon, heures de pointe, fiche (dernière activité), étiquettes explicables, inactivité ; commandes `/me stats`, `/server leaderboard`, `/server inactive`, `/server channels`, `/server stats`, `/me forget`.
- [x] Commandes générales (`/info ping`, `/info user`, `/server info`, `/info avatar`) et `/economy daily` avec série.
- [x] Design system **Components V2** (`discord/ui`) : toutes les réponses sont des panneaux cohérents (Container à couleur par catégorie, sections, galeries, séparateurs) ; interactions `discord/components` : menus, boutons, pagination, modale, confirmation (classement, stats, historique, solde, `/me forget`).
- [x] **Phaéthon** (`domain/phaethon`) : relations, rythme, identité, présence/jeux, résumés mensuels, `/phaethon profile`, `/phaethon search`, `/phaethon compare`, alertes (compte récent, identité changeante, membre régulier silencieux, pic d'activité), purge et effacement.
- [x] `/me card` : carte de profil PNG dessinée par l'addon Rust (avatar, activité, solde), avec mode dégradé sans addon.
- [x] Permissions par rôle (member < moderator < admin < owner), sans `Administrator` requis pour le bot.
- [x] Attribution d'invitation prudente (pas d'attribution en cas d'ambiguïté).

### À faire (dans l'ordre)

- [ ] **Déploiement continu** : suivre « Déploiement continu » du README (Blueprint `render.yaml`, projet Vercel avec racine `apps/panel`, règle de protection de `main` exigeant `bot`, `native`, `docker`, `panel` et `tools`).
- [ ] **Brancher la base** : créer le projet Supabase, renseigner `DATABASE_URL` sur Render, vérifier la reprise après pause.
- [ ] Définir `ADMIN_ROLE_IDS` / `MODERATOR_ROLE_IDS` sur Uwu Server.
- [ ] Publier les nouvelles commandes (6 commandes de premier niveau, 31 sous-commandes ; la publication remplace les anciennes commandes) et activer l'intention Discord « Guild Message Reactions » si besoin (non privilégiée).
- [ ] Valider sur Render le build Docker de l'addon Rust (non testé localement) puis `/me card` en réel.
- [ ] **Phaéthon** : définir `ALERT_CHANNEL_ID` ; pour la présence et les jeux, activer l'intention privilégiée « Presence » dans le portail développeur Discord **avant** de mettre `TRACK_PRESENCE=true` (sinon la connexion est refusée).
- [x] Publication des commandes : automatique au démarrage du bot quand elles ont changé (`REGISTER_COMMANDS_ON_START`, `discord/commands/publish.ts`) ; `bun run commands:register` force une publication.
- [x] Modération de base : `/mod warn|warnings|unwarn|timeout|untimeout|kick|ban|unban|purge` ; chaque action journalisée dans `audit_event` (auteur, cible, motif, résultat), garde-fous de hiérarchie. Reste : donner au bot les permissions *Moderate Members*, *Kick Members*, *Ban Members* et *Manage Messages*.
- [x] **Boutique** (`0023_shop.sql`, `0024_panel_shop.sql`) : rôles (permanents ou temporaires, retirés par le bot à l'échéance), boosts d'argent (`/economy work`, `/economy daily`, intérêts bancaires), objets et consommables (coffre, remise à zéro de `/economy work`, bouclier d'impôt, rôle ou boost à l'usage) ; limites par article (stock, par membre, fenêtre de vente, prérequis rôle / ancienneté / objet) ; revente au serveur (part réglable) ; `/shop view|buy|sell`, `/player inventory|use|gift`, `/shop-admin add|edit|remove|stock|give|take` ; page Shop du panneau (catalogue, ventes, inventaires des membres, réglages). Argent dépensé → réserve (circuit fermé) ; bonus des boosts payé par la réserve hors budget de salaire. **Boosts d'XP : réservés, indisponibles tant qu'il n'y a pas de système d'XP.** Reste : publier les commandes (`bun run commands:register`) après déploiement ; donner au bot la permission *Gérer les rôles* (et un rôle placé au-dessus de ceux vendus).
- [ ] Économie : régler les montants (`/economy work` : 50–150 toutes les heures, plafond de solde 10¹²) ; afficher soldes et historique dans le panneau.
- [x] Panneau : design complet en React (login, serveurs, dashboard, Anti-Raid, Moderation, Phaethon, Balance, Casino, Profiling, Modules, design system), connexion Discord (Supabase), routes protégées (`proxy.ts`), statut du bot lu sur `/api/v1/health`. Le reste est **verrouillé** (cadenas) : voir `apps/panel/src/lib/features.ts`.
- [x] Communauté (migration 0028) : `/suggestion send` anonyme (auteur gardé côté bot 30 jours, jamais montré, votes par réactions), vocaux temporaires à la Draftbot (salon d'origine, nom et limite réglés dans le panneau), journal de messages à la Dyno (contenu en mémoire seulement, opt-in par serveur). Page « Community tools » du panneau. Panneau réorganisé en Gestion (`/manage`) et Utilisateur (`/play`, maquette verrouillée).
- [x] Journal du serveur (migration 0029) : le journal de messages devient un journal complet façon Dyno, sept catégories cochées dans le panneau (messages modifiés et supprimés, arrivées et départs, vocal, rôles, salons, emojis), rendu en panneaux avec avatar, diff des permissions en français. Sidebar du panneau : seule la liste des pages défile, le profil reste visible.
- [x] Casino : dés, roue et plinko (migration 0030) ; événements aléatoires du bot (migration 0031) : pluie de pièces, pluie d'XP, défi de calcul, pendu, réglés depuis le panneau, XP par serveur (`/me xp`).
- [x] Action Nasdaq (migration 0032) : cours réel du Nasdaq-100 (ETF QQQ), trois sources gratuites en cascade (Yahoo, Nasdaq.com, Stooq) avec garde contre les cours aberrants, `/market nasdaq`, `nasdaq-buy`, `nasdaq-sell`, plafonds (50 actions, 2 % de la réserve par vente), carte en lecture seule sur la page Market du panneau.
- [x] Panneau branché sur la base (pas d'API REST) : migration `0007_panel_access.sql` (`panel_admin`, fonctions `panel_role`, `panel_overview`, `panel_recent_audit`), couche `apps/panel/src/lib/panel-db`, dashboard alimenté (messages, pièces, membres actifs, activité horaire, dernières sanctions). Autorisation par la base (RLS/`panel_admin`).
- [ ] **Après le déploiement du bot** (la migration 0007 s'applique au démarrage) : `INSERT INTO panel_admin …` pour chaque administrateur (voir README), variables Vercel, test réel de la connexion.
- [ ] Panneau : faire remplir `panel_admin` par le bot (propriétaire, `Administrator`, `ADMIN_ROLE_IDS`) au lieu d'un `INSERT` manuel.
- [x] **Profiling dans le panneau** (`0020_panel_profiling.sql`) : `member_profile` garde aussi le nom d'utilisateur et le nom des rôles (écrits par le bot avec le nom affiché, rafraîchis quand les rôles changent ou qu'un rôle est renommé) ; `panel_profiling` renvoie les 40 membres présents les plus actifs sur 30 jours, ou ceux qui correspondent à une recherche (nom, nom d'utilisateur, identifiant), avec rôles, date d'arrivée, dernière activité, messages et vocal sur 30 jours, solde, avertissements et messages par jour sur 7 jours. Consultation journalisée (`profiling.viewed`, une fois par heure et par admin).
- [x] **Anti-Raid** (`0021_anti_raid.sql`) : rafale d'arrivées sur fenêtre glissante (comptes récents comptés double), réglages par serveur depuis le panneau ; réponse au choix : observation seule, quarantaine (timeout 24 h, levable depuis Moderation), expulsion ou bannissement des arrivants du raid (propriétaire, admins et bots jamais visés) ; verrouillage des salons (état de chaque salon enregistré en base **avant** modification, restauration exacte des bits touchés, reprise après redémarrage), vérification relevée, alertes de début et de fin ; fin automatique après 2 min sans arrivée ; `/server lockdown`, `/server unlock` et boutons du panneau (`raid_command`) ; historique sur un an ; tout journalisé (`antiraid.*`, `settings.antiraid`). Reste : donner au bot *Gérer les rôles*, *Gérer le serveur*, *Exclure temporairement*, *Expulser*, *Bannir* ; republier les commandes après déploiement.
- [x] **Modules et salon d'alertes** (`0022_modules_and_alerts.sql`) : interrupteurs réels sur le tableau de bord et la page Modules (Anti-Raid, Casino : tous les jeux fermés et réouverts tels qu'ils étaient ; Phaethon : plus d'alertes et page « module off », collecte maintenue ; Profiling : page masquée, `panel_profiling` refuse) ; carte Security branchée (raid en cours, protégé, partiel, non protégé) ; salon d'alertes choisi par `/server alerts` ou dans la page Anti-Raid parmi les salons où le bot écrit (`guild_channel`, tenu par le bot) ; MP aux comptes mis en quarantaine ou expulsés pendant un raid ; Profiling affiche aussi le total depuis l'arrivée ; avertissement Next.js `Date.now()` corrigé (`connection()` avant le client Supabase).
- [ ] Panneau : **noms des membres**. La base ne stocke que des identifiants ; il faut un annuaire (nom, pseudo, avatar) tenu par le bot, nécessaire à Moderation, Phaethon, Profiling et au dashboard (lignes « Muted …4457 »).
- [ ] Panneau, déverrouiller le reste (`apps/panel/src/lib/features.ts`) : fonctions `panel_*` pour Moderation (avertissements, audit), Balance (comptes, grand livre), Profiling ; table de réglages lue par le bot (modules, bascules) ; Anti-Raid et casino restent à construire ; table de commandes pour les actions (bannir…).
- [x] **Phaéthon dans le panneau** (`0019_panel_phaethon.sql`) : score de risque sur 100 en six facteurs (intégrité du compte, coordination, automatisation, contenu, économie, antécédents), calculé à la lecture à partir des données déjà conservées ; liste de surveillance (score ≥ 25), dossier (liens entre comptes, rythme 7 jours, débit 72 h, transferts, casino, faits), variation sur 24 h ; décisions Watch / Dismiss (`phaethon_review`, purgée à 30 jours, effacée par `/me forget`) et bannissement demandé par le panneau puis exécuté par le bot (`moderation_command.action = 'ban'`) ; carte du tableau de bord branchée. Consultation journalisée (`phaethon.viewed`, une fois par heure et par admin). Seuils à ajuster en production.
- [x] Outils internes (`tools/`, voir `docs/dev-tools.md`) : `verify` (tout ce que la CI vérifie, seulement ce que le changement touche), `new` (générer commande, événement, migration, fonction du panneau), `dev:local` (panneau complet sur de vraies migrations, sans Discord ni Supabase), `inventory` (carte générée de ce qui existe), `doctor` ; garde-fous automatiques (dérive du schéma Drizzle, sécurité de toute fonction `panel_*`, RLS partout) ; `CLAUDE.md` et fiches pas à pas pour les LLM ; jobs CI `panel` et `tools`.
- [x] Invariants de sécurité : une action économique ne déclenche jamais de sanction Discord (`domain/` n'importe pas `discord.js`) ; toute action de modération est journalisée.
- [ ] Étendre `/api/v1/health` à l'état de la base.

Critères de sortie : un administrateur voit l'état du bot et l'activité du serveur dans le panneau, modère avec traçabilité, et l'économie de base fonctionne sans perte de données au redémarrage.

## Phases suivantes (non détaillées)

1. **Anti-raid et lockdown réversible** : fait (voir Phase 1). Reste à régler les seuils en production.
2. **Profilage et inactivité** : fait avec Phaéthon et la page Profiling du panneau ; reste l'export administrateur limité.
3. **Économie complète** : transferts, classement, casino, anti-triche explicable avec revue humaine (aucune sanction Discord possible).
4. **Communauté** : onboarding, cartes de bienvenue, salons vocaux temporaires, giveaways. Interactions sociales : fait (`/interact`, `/marry`, GIF et page Social du panneau).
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

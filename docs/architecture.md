# Architecture Sakutina

## Principes

- **Multi-serveur Discord** (depuis le 2026-11-05) : le bot sert tous les serveurs qui l'invitent. Toute donnée est rangée par `guild_id` ; une commande agit toujours sur le serveur de l'interaction (`discord/guild.ts`, `guildIdOf`), jamais sur un serveur fixé. Les réglages propres à chaque serveur (rôles du bot, salon d'alertes) sont dans `guild_settings`. Le bot tient `bot_guild` (ses serveurs) et `guild_manager` (qui peut gérer chaque serveur : Administrateur ou « Gérer le serveur ») à jour pour le panneau (`discord/guilds/guild-sync.ts`). `DISCORD_PRIMARY_GUILD_ID` ne sert plus qu'à reprendre les anciens réglages du serveur historique et à retirer ses anciennes commandes de serveur.
- **Rien sans appelant** : une interface, un paquet ou une dépendance est créé quand la première fonctionnalité en a besoin.
- **Un seul stockage** : PostgreSQL (Supabase). Redis, R2 et le temps réel Supabase attendent un besoin mesuré.
- **Rust seulement pour du travail CPU** : l'addon `packages/native` ne dessine que ; le contenu, les permissions et les règles restent en TypeScript.

## Où trouver quoi

```text
apps/bot/src/
  main.ts                       Point d'entrée : lit la config et démarre l'application
  app/                          Assemblage : fabrique les pièces et les relie
    start-application.ts          Orchestre le démarrage et l'arrêt propre
    storage.ts                    Choisit PostgreSQL ou la mémoire pour tous les stockages
    card-renderer.ts              Branche l'addon Rust (ou désactive /me card s'il manque)
    background-jobs.ts            Tâches périodiques : écriture de l'activité, purge à 30 jours
  domain/                       Règles métier pures : ni Discord, ni SQL, ni HTTP
    activity/                     Compteurs (11), tampon, suivi vocal par salon, analyses (classements, totaux)
    audit/                        Événements d'audit et interface de journal
    cards/                        Interface CardRenderer (le dessin est fait ailleurs)
    economy/                      Comptes, grand livre, règles (/economy work, dépôt, retrait, dépense)
    shop/                         Boutique : catalogue, achats, inventaire, effets, planificateurs purs (voir « Boutique »)
    social/                       Interactions, mariage, GIF : actions, service, effets du mariage (voir « Social »)
    health/                       Instantané de santé du bot
    insights/                     Étiquettes explicables (actif, inactif, bavard…) et leurs seuils
    invites/                      Attribution d'une arrivée à une invitation
    moderation/                   Avertissements, durée de timeout, garde-fous de hiérarchie
    members/                      Fiche minimale d'un membre (dates) et détection d'inactivité
    phaethon/                     Profilage : relations, rythme, présence, identité, dossier, recherche, alertes
    permissions/                  Rôles du bot : member < moderator < admin < owner
  discord/                      Tout ce qui parle à Discord
    client.ts                     Création du client discord.js et des intents
    handler-context.ts            Dépendances fournies aux commandes et aux événements
    messages.ts                   Textes affichés aux utilisateurs (français)
    ui/                           Design system Components V2 : thème, panneaux, contrôles, envoi des réponses
    components/                   Boutons, menus et modales : identifiants, gestionnaires par espace de noms
    formatting.ts                 Montants, durées, temps vocal
    commands/                     Slash commands
      index.ts                      Liste unique des commandes
      command.ts                    Forme d'une commande (définition, rôle minimal, handler)
      administration/               /server health, /phaethon activity (admin et owner)
      economy/                      /economy balance, /economy work, /economy daily, /economy deposit, /economy withdraw, /economy history
      general/                      /info ping, /info user, /server info, /info avatar
      tracking/                     /me stats, /server leaderboard, /server inactive, /server channels, /server stats, /me forget
      phaethon/                     /phaethon profile, /phaethon search, /phaethon compare (admin et owner) et leurs panneaux
      profile/                      /me card et le contenu de la carte
      shop/                         /shop view, buy, sell et le catalogue interactif
      player/                       /player inventory, use, gift
      shop-admin/                   /shop-admin add, edit, remove, stock, give, take (admin)
      interact/                     /interact <action> (24 actions) et le bouton « rendre »
      marry/                        /marry propose, divorce, status
    alerts/                       Publication des alertes de Phaéthon dans ALERT_CHANNEL_ID
    commands/publish.ts           Publication des slash commands : au démarrage seulement si elles ont changé (comparées à celles de Discord)
    status/                       Profil du bot : statut « en ligne » / « Regarde … » (phrase changeante, 5 min, textes dans messages.ts) et ligne « Version x.y.z » en fin de bio (version de apps/bot/package.json + commit Render)
    events/                       Un fichier par événement Discord (+ index.ts, la liste unique)
    invites/                      Lecture des invitations Discord (utilise discord.js)
  database/                     Implémentations des stockages définis dans domain/
    postgres/                     Production
      connection.ts                 Pool de connexions et type Database
      migrate.ts                    Applique les migrations SQL au démarrage
      migrations/                   NNNN_nom.sql, les migrations font foi
      schema/                       Tables Drizzle, un fichier par domaine
      repositories/                 PostgresActivityStore, PostgresMemberStore, PostgresAuditLog, PostgresEconomyStore
    in-memory/                    Développement et tests (données perdues au redémarrage)
  http/                         Serveur HTTP : /api/v1/health et /api/v1/ready
  shared/                       Utilitaires sans logique métier : logger, téléchargement borné
  scripts/                      register-commands.ts : publie les slash commands
tools/                          Outils internes : verify, new, dev:local, inventory, doctor (voir dev-tools.md)
packages/
  config/                       Configuration validée (variables d'environnement)
  native/                       Addon Rust : rendu des cartes (voir son README)
```

Les tests de `apps/bot/test/` reproduisent cette arborescence : `test/domain/economy/` teste `src/domain/economy/`.

## Règle de dépendance

| Dossier | Peut importer | Ne doit jamais importer |
| --- | --- | --- |
| `domain` | lui-même | `discord.js`, `discord`, `database`, `http`, `app`, `drizzle-orm`, `postgres` |
| `database` | `domain`, `shared` | `discord.js`, `discord`, `http`, `app` |
| `discord` | `domain`, `shared` | `database`, `http`, `app` |
| `http` | `domain`, `shared` | `discord.js`, `discord`, `database`, `app` |
| `shared` | lui-même | tous les autres dossiers |
| `app` | tout | — (c'est la seule couche qui assemble) |

`test/architecture.test.ts` applique ce tableau : un import interdit fait échouer les tests. Les interfaces de stockage vivent dans `domain` ; leurs implémentations dans `database`.

Quand une fonctionnalité grossit (modération, économie), elle gagne un dossier dans `domain/` et un dossier dans `discord/commands/` ; rien d'autre ne bouge.

## Flux de données de l'activité

1. Les événements Discord incrémentent `ActivityTracker` (tampon de deltas en mémoire).
2. Le vocal passe par `VoiceSessionTracker` (entrées/sorties → durées). Au démarrage, les membres déjà en vocal sont réhydratés.
3. Toutes les 60 s (et à l'arrêt), `app/background-jobs.ts` fait un point de contrôle vocal puis `ActivityService.flush` écrit les deltas de façon additive (`ON CONFLICT DO UPDATE`). Un échec remet les deltas en tampon.
4. Toutes les 6 h (et au démarrage), purge à 30 jours de `activity_daily` et `audit_event`.
5. `/phaethon activity` additionne le store et le tampon non encore écrit.

Sans `DATABASE_URL` (hors production uniquement), les stores mémoire sont utilisés ; la production refuse de démarrer sans base.

## Suivi des membres

Ce que le bot enregistre, par membre et par jour UTC (`domain/activity/counters.ts`) : messages, caractères écrits, réponses, pièces jointes, mentions, réactions données et reçues, temps vocal, arrivées, départs, invitations attribuées. S'y ajoutent le détail **par salon** (messages et vocal), un agrégat **anonyme par heure** (sans identifiant de membre) et une **fiche minimale** par membre (première observation, arrivée, départ, dernière activité).

**Jamais enregistré** : le contenu des messages, le contenu ou le nom des pièces jointes, les liens, le statut personnalisé. Seule la longueur d'un message passe, comme nombre. La présence (statut, jeux) n'est suivie que par Phaéthon, si `TRACK_PRESENCE` est activé (voir plus bas).

Flux : les événements Discord (`message-create`, `message-reaction-add`, `voice-state-update`, `guild-member-add`, `guild-member-remove`) alimentent `ActivityTracker` (tampon). Toutes les 60 s, `ActivityService.flush` écrit la présence (idempotente) puis les compteurs (additifs) ; un échec remet le lot en tampon. Au démarrage, le bot recharge les sessions vocales et crée les fiches des membres déjà présents.

Accès : chacun voit **ses propres** statistiques (`/me stats`, `/me card`) ; l'activité des autres, les classements d'activité, `/server inactive`, `/server channels`, `/server stats`, `/phaethon profile`, `/phaethon search` et `/phaethon compare` sont réservés aux administrateurs. Le classement de richesse est public (monnaie de jeu).

Conservation : compteurs, détails par salon et agrégats horaires sont purgés à 30 jours (le détail quotidien est d'abord résumé par mois, voir Phaéthon) ; la fiche d'un membre parti est purgée 30 jours après son départ. `/me forget confirm:true` efface à la demande les compteurs, les salons, la fiche et l'économie du demandeur : son solde retourne à la réserve du serveur, ses actions Casino au serveur, son compte et son grand livre sont supprimés et son identifiant retiré des journaux des caisses (le journal d'audit est conservé, purgé à 30 jours).

Étiquettes (`domain/insights`) : « nouveau », « actif », « inactif », « bavard », « pilier vocal », « sociable », « partageur de médias ». Chacune est calculée sur 30 jours avec des seuils écrits dans `insight-rules.ts` et s'affiche avec sa mesure et son seuil : ce sont des indications, pas des jugements.

## Phaéthon : le profilage du serveur

`domain/phaethon` réunit ce que le bot sait de chaque membre, **uniquement sous forme de métadonnées** : nombres, durées, noms publics, dates. Le contenu d'un message n'est lu que pour en mesurer la longueur et n'est jamais conservé ; le statut personnalisé et les détails d'activité (titre d'un morceau) sont ignorés.

| Donnée | Source | Table | Conservation |
| --- | --- | --- | --- |
| Relations (réponses, mentions, réactions, vocal commun) | `message-create`, `message-reaction-add`, `voice-state-update` | `social_edge_daily` | 30 j |
| Rythme (messages par heure UTC et par membre) | `message-create` | `member_hour_daily` | 30 j |
| Temps en ligne / absent / ne pas déranger | `presence-update` (si `TRACK_PRESENCE`) | `presence_status_daily` | 30 j |
| Activités Discord (jeu, musique, stream) | `presence-update` | `presence_game_daily` | 30 j |
| Changements de pseudo, nom, avatar, rôles, boost, timeout | `guild-member-update`, `user-update` | `identity_event` | 30 j |
| Résumé mensuel (les 11 compteurs + jours actifs) | purge du détail quotidien | `activity_monthly` | tant que le membre est présent, +30 j après son départ |
| Alertes déjà émises | `PhaethonService` | `phaethon_alert` | 30 j |

Flux : les événements alimentent `PhaethonTracker` (tampon de deltas, comme `ActivityTracker`) ; le vocal commun vient de `VoiceCoPresence` (temps crédité à chaque paire présente dans un salon d'au plus 25 membres) et la présence de `PresenceSessions`. Toutes les 60 s, `PhaethonService.flush` écrit les deltas de façon additive ; un échec remet le lot en tampon. La purge (toutes les 6 h) résume d'abord le détail quotidien par mois, dans la même transaction que sa suppression.

Consultation (admin et owner, toujours en privé et **journalisée** dans `audit_event` : `profile.viewed`, `profile.compared`, `profile.searched`) :
- `/phaethon profile member` : dossier complet (identité, activité, rythme, salons, relations, présence, jeux, chronologie d'identité, mois précédents, étiquettes) ;
- `/phaethon search` : membres par critères combinés (messages, vocal, oiseau de nuit, ancienneté, inactivité, jeu, étiquette, échanges avec un membre) ;
- `/phaethon compare` : deux membres côte à côte (activité, échanges entre eux, contacts et jeux en commun, ressemblance de rythme).

Alertes (`ALERT_CHANNEL_ID`, évaluées toutes les 30 min, jamais deux fois la même grâce à `phaethon_alert`) : compte Discord créé depuis moins de 7 jours qui rejoint, au moins 4 changements de nom ou d'avatar en 24 h, membre régulier sans aucune activité depuis 5 jours, pic de messages supérieur à 5 fois sa moyenne. Seuils dans `phaethon-rules.ts`, mesure et seuil toujours affichés.

Droit à l'effacement : `/me forget` reste ouvert à tous et efface aussi les données de Phaéthon du demandeur, **comme source et comme cible** des relations, ainsi que ses résumés mensuels. Les données des membres partis sont effacées 30 jours après leur départ.

Présence : l'intention privilégiée « Presence » doit être activée dans le portail développeur avant de mettre `TRACK_PRESENCE=true` ; sans elle, Discord refuse la connexion. Limite connue : l'auteur d'une réponse n'est connu que s'il est mentionné ou en cache (aucun appel réseau par message).

## Modération

Section `/mod` : `warn`, `warnings`, `unwarn`, `timeout`, `untimeout`, `kick`, `ban`, `unban`, `purge`. Modérateur pour `warn`, `warnings`, `timeout`, `untimeout`, `kick`, `purge` ; administrateur pour `ban`, `unban`, `unwarn`.

Toute sanction passe par `discord/commands/moderation/shared.ts` (`sanction`) : récupération de l'auteur et de la cible, **garde-fous** (`domain/moderation/moderation-rules.ts`), action Discord, journal d'audit, message privé à la cible, réponse privée au modérateur. Garde-fous : pas contre soi-même, le bot ou le propriétaire ; la cible doit avoir un rôle du bot **strictement inférieur** et un plus haut rôle Discord **strictement inférieur** (sauf pour le propriétaire du serveur) ; le bot doit pouvoir agir (`kickable`, `bannable`, `moderatable`). Un bannissement peut viser un utilisateur absent du serveur (par son identifiant). Une action n'est jamais tentée sans que son résultat soit journalisé : `ok`, `refused:<raison>` ou `failed`.

Journal : `audit_event` (`moderation.warn|unwarn|timeout|untimeout|kick|ban|unban|purge`) avec auteur, cible, motif et résultat ; purgé à 30 jours comme tout l'audit. Les **avertissements** sont à part (`moderation_warning`, migration 0006) car ils servent de mémoire aux modérateurs : conservés **un an** ou jusqu'à `/mod unwarn`, et **non effacés par `/me forget`** (comme l'audit, c'est annoncé dans le dialogue d'effacement). Le message privé envoyé à la cible (avertissement, timeout, expulsion, bannissement) est au mieux : des messages privés fermés ne bloquent jamais la sanction. `purge` lit les derniers messages pour les supprimer, sans les conserver, et ne touche pas à ceux de plus de 14 jours (limite de Discord).

Invariant : `domain/` n'importe jamais `discord.js` (vérifié par test) ; une opération économique ne peut donc déclencher aucune sanction.

## Anti-raid

`domain/anti-raid` décide, `discord/anti-raid` exécute.

- **Détection** (`join-burst.ts`, en mémoire) : les arrivées d'un serveur sur une fenêtre glissante (`antiraid_window_seconds`) ; un compte Discord plus jeune que `antiraid_min_account_age_days` (date lue dans son identifiant) compte double. Le seuil atteint, un raid est ouvert en base (`raid_event`, un seul ouvert par serveur grâce à un index unique partiel) et les comptes de la fenêtre en font partie, comme chaque arrivant suivant. Une rafale prend fin après 2 minutes sans arrivée ; un verrouillage manuel (`/server lockdown`, panneau) seulement quand un administrateur le lève.
- **Réponse** : `watch` (observation : alerte et historique, rien d'autre), `quarantine` (timeout de 24 h, enregistré comme mute, donc levable depuis la page Moderation), `kick`, `ban` (messages de la dernière heure supprimés). Le propriétaire, les membres *Administrateur* ou *Gérer le serveur* et les bots ne sont jamais visés. Chaque action et chaque échec sont journalisés (`antiraid.quarantine|kick|ban`).
- **Verrouillage réversible** (`lockdown.ts`) : la surcharge de @everyone de chaque salon où l'on écrit est enregistrée dans `raid_lockdown_channel` d'un seul tenant **avant** toute modification, avec le niveau de vérification d'avant ; puis le bot refuse écrire, écrire dans les fils, créer des fils et réagir. À la fin, seuls ces bits reprennent exactement leur état d'avant (`overwrites.ts`) : un changement fait pendant le raid sur d'autres permissions est conservé ; la vérification n'est rétablie que si personne ne l'a changée. Chaque salon rétabli est retiré de la table : un redémarrage reprend le raid et ne refait que ce qui reste. Limite : un rôle qui a une autorisation explicite d'écrire dans un salon n'est pas bloqué par la surcharge de @everyone.
- **Panneau** : `panel_antiraid` (réglages, raid en cours, arrivées des 10 dernières minutes lues dans `audit_event`, historique), `panel_set_antiraid` (journalisé `settings.antiraid`), `panel_request_raid` (file `raid_command`, relevée toutes les 5 s avec la fin des raids calmes).
- **Conservation** : `raid_event` un an (compteurs et administrateurs, aucun membre visé), `raid_command` traitées 30 jours.

## Panneau web : lecture de la base

Le bot écrit en base (compteurs toutes les 60 s, comme décrit plus haut) ; le panneau (`apps/panel`) la **lit directement**, sans API REST. Choix du 2026-11-05 : la base est la seule source de vérité, et une API n'aurait montré que le tampon en mémoire du bot.

- **Aucun secret côté panneau.** Le panneau interroge Supabase avec la session de l'utilisateur connecté (Discord OAuth). Les tables ont RLS sans politique : elles restent illisibles pour `anon` et `authenticated`.
- **Une porte d'entrée : les fonctions `panel_*`** (`SECURITY DEFINER`, migration `0007`). Chacune appelle `panel_assert_admin(guild_id)` puis renvoie un agrégat prêt à afficher (`panel_overview`, `panel_recent_audit`). Le rôle de l'appelant vient de `auth.identities` (fournisseur Discord) croisé avec `panel_admin` (ajouts manuels, prioritaires), puis, si le bot est sur le serveur, avec `bot_guild.owner_id` (propriétaire) et `guild_manager` (gestionnaires synchronisés par le bot, migration `0008`) ; jamais avec `user_metadata` que l'utilisateur peut modifier. `EXECUTE` est retiré à `PUBLIC` et `anon`.
- **Côté panneau** : `src/lib/panel-db/` (appel des fonctions, validation de la réponse, jamais de confiance aveugle). Un refus de la base (`42501`) devient « accès refusé », toute autre panne « indisponible ».
- **Sanctions et auto-modération** : `moderation_sanction` tient les mutes et bannissements actifs (le journal d'audit, purgé à 30 jours, ne peut pas porter un bannissement permanent) ; elle est alimentée par les commandes, l'auto-modération et les événements Discord (ban, timeout), et purgée 30 jours après la fin. Le panneau lève une sanction en écrivant une demande dans `moderation_command` ; le bot la lit toutes les 5 s, agit sur Discord, journalise au nom de l'administrateur et clôt la demande. L'auto-modération (`domain/moderation/automod.ts`, appliquée par `discord/automod/enforce.ts`) lit le texte d'un message pour décider puis l'oublie : seule la règle enfreinte est journalisée ; les filtres sont éteints par défaut et réglés par serveur.
- **Présentation** : les nombres s'affichent exacts jusqu'à 9 999 puis abrégés avec une décimale au plus (`12,3 k`, `500,2 k`, `1 M` côté bot en français ; `12.3K`, `500.2K`, `1M` côté panneau) : `formatShort` (bot) et `short` (panneau). Les infobulles des graphiques, les champs de saisie et le titre d'un solde du panneau gardent la valeur exacte, parce que c'est là qu'on la cherche. Les boutons et menus d'un message du bot sont **toujours sous le panneau, jamais dedans** (`rows` de `createPanel`). Une réponse tient en un texte court : le résultat d'abord, le détail en petit dessous, sans champs ni horodatage quand ils n'apportent rien.
- **Casino** (`domain/casino/`) : règles et tirages purs (`slots.ts`, `blackjack.ts`, `roulette.ts`, `coinflip.ts`, `dice.ts`, `wheel.ts`, `plinko.ts`), aléa par `crypto.getRandomValues` (jamais `Math.random`) et injectable pour les tests. `CasinoService` ne fait que valider la mise (10 à un plafond par jeu) et faire passer l'argent par l'économie : un jeu à issue immédiate s'écrit en **une** entrée de grand livre atomique (`settle`, raisons `casino:<jeu>:win|loss`, rien en cas d'égalité) ; le blackjack prélève la mise au début (`spend`), verse le gain à la fin (`credit`) et garde la main en mémoire le temps de la partie (terminée d'office après 2 minutes sans action ou à l'arrêt du bot : aucune mise perdue). Rendements : machine à sous ≈ 96 %, pile ou face 98 % (49 % de gagner), roulette européenne 97,3 %, blackjack ≈ 99 % (blackjack 3:2, le croupier s'arrête sur tous les 17), dés 97 % (chance choisie de 10 à 90 %, gain = mise × 97 / chance, arrondi à l'inférieur), roue 95 % (20 cases de ×0 à ×10, tables fixes), plinko 96,2 à 96,6 % selon le risque (faible, moyen, élevé ; 8 rangées). Tous les rendements sont **strictement inférieurs à 100 %** et le pire gain net de chaque jeu (`WORST_NET`) borne la mise maximale. Un jeu ne déclenche jamais de sanction Discord. Le panneau `/casino` n'est pas construit : il l'annonce.
- **Circuit fermé (SB-CLE, migration 0018)** : aucune pièce n'est créée à partir de rien. Par serveur, l'argent vit dans les comptes des membres et trois caisses (`domain/economy/pools.ts`) : la **réserve** (`guild_treasury`), le **compte du casino** et la **cagnotte du jackpot** (`casino_fund`, journal `casino_entry`). Deux seules créations, journalisées dans `treasury_entry` : la dotation de lancement de la réserve (`genesis`, 1 000 000, posée par un déclencheur à la création du trésor, qui en sort aussi l'apport de 100 000 du casino) et la dotation d'arrivée d'un nouveau membre (`arrival`, 5 000, une fois par membre). Chaque opération reçoit l'état des caisses, verrouillé dans la même transaction (comptes, puis réserve, puis casino), et renvoie ses déplacements (`PoolChange`) ; le stockage refuse tout ce qui ferait passer une caisse sous zéro. **Salaires** (`salary.ts`) : chaque jour UTC, un budget de `salary_budget_permille` ‰ de la réserve (1 % par défaut), partagé entre les membres actifs des 7 derniers jours (compté au début du jour) ; `/economy daily` en vise 40 % par actif (+5 % par jour de série), `/economy work` le reste sur 6 travaux attendus (50 à 150 %) ; budget épuisé = refus `salary_exhausted`, sans délai. **Casino** : les pertes vont au compte du casino (5 % au jackpot), qui paie les gains ; la mise maximale est la plus petite de celle du serveur, de 1 % du compte et de celle dont le pire gain (`WORST_NET`) reste sous 20 % du compte ; le casino ferme pour la journée après avoir perdu 10 % de son solde du matin ; trois 7 à la machine à sous gagnent la cagnotte entière. **Action Casino** : 1 000 actions, cours = compte du casino ÷ actions (centièmes, arrondi vers le bas), donc perdre exprès ne rapporte jamais ; le serveur est la contrepartie (achat au cours arrondi vers le haut, vente arrondie vers le bas, 1 % de frais), l'argent passe par la réserve et ne touche pas au cours ; bougies de 15 min (gardées 30 jours) et du jour dans `market_candle`. **Dimanche** (`weekly.ts`, `app/weekly-runner.ts`, une fois par semaine grâce à `economy_week_run`) : impôt sur la fortune au-delà de max(10 000, 3 × fortune médiane), à `wealth_tax_permille` ‰ (actifs) ou `idle_tax_permille` ‰ (sans opération depuis 14 jours), pris au portefeuille puis à la banque ; puis bénéfice du casino de la semaine (pertes reportées) : 20 % en dividendes au prorata des actions (la part des actions du serveur va à la réserve), 30 % d'impôt à la réserve, les restes d'arrondi au casino.
- **Réserve du serveur** (`guild_treasury` : solde ; `treasury_entry` : journal immuable, montant signé) : rien de ce que le serveur prélève ne disparaît. La taxe de `/economy pay` y entre, ainsi que l'impôt sur la fortune, l'impôt du casino et l'argent des actions vendues ; elle paie les salaires, le solde de départ, les intérêts et le rachat des actions, jamais au-delà de son solde. Le trésor **n'est pas un compte de membre** : absent du classement et des pièces en circulation. Chaque mouvement est une `TreasuryMove` portée par la `Mutation` du compte, donc écrit dans la **même transaction** que le grand livre et rejoué avec lui par l'idempotence ; ordre de verrouillage fixe, comptes puis trésor, aussi dans `panel_treasury_pay_out`. `/server treasury` le montre. Depuis le panneau, un administrateur **verse** une somme à un membre (`panel_treasury_pay_out` : un membre connu du serveur, montant 1 à 10¹², trésor suffisant, plafond de portefeuille respecté, sinon refus 22023 ; écrit en un bloc le grand livre du membre (`earn`, raison `treasury:payout`), le journal du trésor et l'audit `treasury.payout` avec l'auteur). Le choix du membre passe par `panel_find_members` (recherche par nom, jamais un autre serveur).
- **Intérêts de la banque** (`guild_settings.bank_interest_permille`, 0 à 50 ‰ par jour, désactivé par défaut ; réglé depuis Economy rules) : la règle pour qu'ils ne dérèglent pas l'économie est qu'ils sont **payés par le trésor, jamais créés** (`domain/economy/interest.ts`, fonction pure `planInterest`). La somme des soldes et du trésor ne change donc pas. Garde-fous : seule la part **restée en banque 24 h** rapporte (`min(banque aujourd'hui, banque il y a 24 h)`, lue dans `bank_after` du grand livre, ce qui neutralise « déposer juste avant, retirer juste après »), plafonnée à 100 000 par membre (pas d'emballement des gros soldes) ; une distribution n'utilise jamais plus de 25 % du trésor (il ne se vide pas d'un coup et reste de quoi verser depuis le panneau) et, si le total dépasse cette limite, chaque part est réduite dans la même proportion ; un trésor vide ne verse rien. Versé **au portefeuille** (écriture `earn`, raison `interest`, clé `interest:<jour>:<membre>`), pas à la banque : pas d'intérêts composés. Une fois par jour UTC et par serveur : la clé `(serveur, jour)` de `interest_run` est prise en premier dans la transaction `accrueInterest`, donc un redémarrage ou un second bot ne verse pas deux fois. `app/interest-runner.ts` est appelé toutes les 30 minutes par `background-jobs.ts` ; le premier passage de la journée verse.
- **Écrire depuis le panneau** : une fonction `panel_set_*` (`SECURITY DEFINER`, `panel_assert_admin` en première ligne, arguments `DEFAULT NULL` = « ne pas changer », valeurs hors limites refusées avec `22023`, jamais rognées), qui journalise l'auteur (`panel_caller_discord_id()`) dans `audit_event`. Le panneau n'agit jamais sur Discord : les réglages vont dans `guild_settings` (cache de 60 s côté bot), et une action à exécuter par le bot passera par une file que le bot lit. Côté Next.js : un Server Action valide la forme, la base décide de l'accès.
- **Inventaire d'un membre dans Profiling** : la fiche d'un membre (page Profiling) montre son inventaire (objets, boosts, protection d'impôt, rôles temporaires) en **lecture seule**, chargé à l'ouverture de la fiche par l'action serveur `loadMember` (la fonction `panel_shop_member` de la migration 0024 : administrateur du serveur requis, un seul serveur, aucune migration de plus). Donner ou retirer un objet reste dans Shop → Players, journalisé.
- **Identité des membres** : `member_profile.display_name` et `avatar` (hash) servent au panneau (Top Holders…). Mêmes règles que la fiche : purgés 30 jours après le départ, effacés par `/me forget`.
- **Deux côtés (2026-12-04)** : `/servers/<id>/manage/…` (Gestion : tout ce qui existait, plus « Community tools ») et `/servers/<id>/play/…` (Utilisateur : Wallet, Daily & work, Casino), choisis par un sélecteur en haut de la barre latérale (`lib/nav.ts`, `sideOf`). Le côté Utilisateur est pour l'instant une **maquette verrouillée** (`<Locked feature="player">`, chiffres inventés). Règle quand il sera construit : le panneau appelle le **code d'économie et de casino du bot** (mêmes récompenses, délais, tirages, limites), jamais une copie qui pourrait diverger ; il apporte du confort, aucun avantage. Les anciennes adresses `/servers/<id>/<page>` redirigent vers `manage/<page>` (`MANAGE_PAGES` dans `next.config.ts`).
- **Ajouter une vue** : une fonction `panel_*` dans une nouvelle migration (avec `panel_assert_admin` en première ligne et un test dans `test/database/postgres/panel-access.test.ts`), un lecteur dans `lib/panel-db`, puis passer la section à `wired: true` dans `apps/panel/src/lib/features.ts`.
- **Actions** (bannir, révoquer un mute…) : la base seule ne peut pas les exécuter, Discord n'est joignable que par le bot. Prévu : une table de commandes que le panneau écrit et que le bot consomme (à concevoir).

## Base de données

Migrations (0001 initiale, 0002 économie, 0003 suivi, 0004 récompense quotidienne, 0005 Phaéthon, 0006 modération, 0007 accès du panneau) SQL versionnées dans `database/postgres/migrations/` (`NNNN_nom.sql`, instructions séparées par `--> statement-breakpoint`), appliquées au démarrage et enregistrées dans `schema_migrations`. Le dossier `schema/` (Drizzle) doit rester aligné avec elles. Les tables ont RLS activé sans politique : la clé `anon` de Supabase ne peut rien lire ; seul le rôle de connexion du bot y accède.

Les tests de persistance tournent sur PGlite (PostgreSQL en WebAssembly), sans service externe.

## Économie

`domain/economy` : `EconomyService` (règles : `work`, `deposit`, `withdraw`, `spend`, historique) au-dessus d'un `EconomyStore` dont toute écriture passe par `transact`. `transact` verrouille le compte (`SELECT ... FOR UPDATE`), rejoue le résultat si la clé d'idempotence (l'ID de l'interaction Discord) est déjà connue, puis écrit le compte et l'entrée de grand livre dans la même transaction ; un refus métier (`EconomyError`) n'écrit rien.

Fichiers : `economy-rules.ts` (montants et délais), `economy-error.ts` (refus métier), `economy-types.ts` (compte et entrée de grand livre), `economy-store.ts` (interface), `economy-service.ts` (règles).

Garde-fous en base (migration `0002_economy.sql`) : soldes entre 0 et 10¹² (`CHECK`), montants de grand livre strictement positifs, clé d'idempotence unique par serveur, et trigger qui interdit `UPDATE` et `DELETE` sur `economy_ledger`. `seq` donne l'ordre d'insertion strict. Les montants sont des entiers JavaScript sûrs. `domain` n'importe jamais `discord.js` (vérifié par test) : une opération économique ne peut déclencher aucune sanction Discord.

Les données d'économie ne sont pas soumises à la purge de 30 jours (ce sont des comptes, pas de l'activité).

## Boutique

`domain/shop` : `ShopService` au-dessus d'un `ShopStore`. Un **article** (`shop_item`) a un type (`role`, `boost`, `object`, `consumable`), un prix (1 à 10⁹), un `effect` (JSON : rôle, boost d'argent, coffre, remise à zéro de `/economy work`, bouclier d'impôt) et des limites facultatives (stock du serveur, achats par membre, fenêtre de vente, prérequis : rôle, ancienneté, objet possédé). `shop_inventory` garde les objets et consommables ; un rôle ou un boost s'applique **à l'achat** (jamais dans l'inventaire : ni revendable ni transférable). Les catégories sont libres (`shop_category`). Supprimer un article l'**archive** : il quitte la vente, ceux qui le possèdent le gardent. Aucun achat n'est annoncé publiquement.

- **Circuit fermé** : l'argent dépensé va à la réserve ; la revente (part réglable de 0 à 100 %), un coffre et un remboursement la débitent, jamais au-delà de son solde. Le bonus d'un boost est payé par la réserve **hors du budget de salaire** (il ne mange pas ce que les autres membres peuvent gagner) ; l'intérêt boosté reste sous le plafond de 25 % du trésor. Les boosts d'un même type ne se cumulent pas : la durée s'additionne et le plus fort multiplicateur est gardé, sous le plafond du serveur (`boost_max_percent`, 200 % par défaut). Le bouclier d'impôt exclut du prélèvement du dimanche (le membre compte quand même dans la médiane).
- **Atomicité** : `ShopStore.run(guild, membre, clé, {at, itemIds, purchaseId}, planner)` lit et verrouille (verrou consultatif du membre → lignes d'articles → compte → caisses), appelle un **planificateur pur** (`planPurchase`, `planSell`, `planUse`, `planRefund` : état en entrée, écritures en sortie) puis écrit le compte, les caisses, le stock, l'inventaire, l'achat et les effets dans **une** transaction (`transactIn` côté PostgreSQL, `transactLoose` côté mémoire). L'idempotence passe par le grand livre : rejouée, une opération n'écrit rien (« Déjà traité »). Les deux stockages (mémoire et PostgreSQL) passent la même suite de tests.
- **Rôles Discord** : un achat de rôle vérifie la hiérarchie **avant** de payer (`RoleGateway.check`), donne le rôle **après** le paiement et rembourse automatiquement (`planRefund`) si Discord refuse. Un rôle temporaire est enregistré dans `shop_role_grant` ; `expireShopRoles` (toutes les minutes, `app/background-jobs.ts`) le retire à l'échéance, y compris après un redémarrage. L'utilisation d'un consommable-rôle qui échoue rend l'objet.
- **Effets sur l'économie** : `EconomyService` lit les boosts et le bouclier par l'interface `EconomyEffects` (que `ShopService` implémente) : l'économie ne connaît pas la boutique.
- **Données** : `/me forget` efface inventaire, achats, boosts et rôles temporaires, **sans remboursement**. Les boosts expirés sont purgés (`purgeExpired`).
- **Discord** : catalogue et inventaire interactifs (`components/shop.ts`, espace `sh` ; `components/inventory.ts`, espace `iv`), menus et boutons limités à leur auteur, saisie de quantité en modale (1 à 100), autocomplétion des articles (`Command.autocomplete`). `/player inventory member:` laisse un **administrateur** regarder l'inventaire d'un autre membre : lecture seule (pas de menu d'usage), réponse privée, refus pour un membre ordinaire (se viser soi-même reste permis). Les commandes d'administration (`/shop-admin …`) journalisent dans `audit_event` (`shop.item.created|updated|archived`, `shop.stock`, `shop.give`, `shop.take`).
- **Panneau** (page Shop, `0024_panel_shop.sql`) : `panel_shop` (réglages, catégories, articles avec ventes et nombre de détenteurs), `panel_shop_sales` (recettes sans les remboursements, un point par jour UTC, meilleures ventes, derniers achats), `panel_shop_members` / `panel_shop_member` (inventaires), et les écritures `panel_set_shop_settings`, `panel_set_shop_category`, `panel_set_shop_item`, `panel_set_shop_item_state`, `panel_set_shop_inventory`. Les bornes sont **revalidées en SQL** (mêmes que `shop-catalog.ts` et la migration 0023), chaque écriture est journalisée avec son auteur (`source: panel`). Le panneau n'a pas accès à Discord : il ne peut ni donner ni retirer un rôle, et ne met dans un inventaire que des objets et consommables de membres connus du serveur.

## Social

`domain/social` : `SocialService` au-dessus d'un `SocialStore`. Trois choses : les **interactions** (`/interact <action>`, 24 actions : câlin, bisou, tape…, avec ou sans cible), le **mariage** (`/marry propose|divorce|status`) et les **GIF**.

- **Actions** : la liste vit dans `domain/social/social-types.ts` (`SOCIAL_ACTIONS`) et dans la fonction SQL `social_actions()`. Sans réglage, une action est ouverte ; un administrateur la coupe depuis le panneau (`social_action`), ou coupe tout le module / le mariage (`social_settings`). `social_count` retient « combien de fois ce membre a reçu cette action sur ce serveur » : un compteur de jeu, conservé **jusqu'à une remise à zéro (panneau) ou `/me forget`**, sans lien avec la purge de 30 jours. Aucun message n'est jamais conservé. Pas de limite de salon ni de délai d'attente.
- **Messages privés** : les groupes `interact`, `marry`, `social` et `bot` sont publiés avec `directMessages: true` (`CommandGroup`) : contextes serveur, message privé avec le bot et conversation privée, installation sur un serveur **ou sur un compte** (Discord règle cela par commande de premier niveau, donc pour tout le groupe ; `buildApplicationCommands`). Toutes les autres commandes restent réservées aux serveurs et le routeur les refuse hors serveur ; tout groupe `directMessages` doit n'avoir que des commandes de rôle `member` (testé). Sans serveur, personne n'a de rôle du bot, il n'y a ni réglage, ni action fermée, ni GIF de serveur (nekos.best, sinon les GIF de secours), et le mariage est toujours ouvert. Les compteurs ont une **portée** (`socialScopeOf`) : l'identifiant du serveur, ou `dm:<salon>` en conversation privée, rangée dans la même colonne `guild_id` (aucune clé étrangère, donc pas de migration). Chaque conversation a donc ses compteurs, séparés de ceux des serveurs et des autres conversations ; le panneau d'un serveur ne les voit jamais (un `guild_id` `dm:…` n'est celui d'aucun serveur). `/me forget` les efface (`forgetDirectMessages`, une seule fois, quel que soit le nombre de serveurs) ; `/me forget` n'existant que sur un serveur, quelqu'un qui n'a que l'installation sur son compte ne peut pas encore les effacer. Les boutons « rendre » (`ia`) et accepter/refuser (`mr`) sont les seuls composants ouverts hors serveur (`ComponentHandler.directMessages`).
- **Compteurs reçus et donnés (0027)** : `social_count` (reçu) et `social_given` (fait) ont la même forme et la même portée. Une interaction avec cible compte pour la cible **et** pour son auteur ; sans cible, rien n'est donné. `/social stats` (par membre) et `/social top` (dix premiers, reçus ou faits, toutes actions ou une seule) lisent la portée de l'interaction (serveur ou conversation). La remise à zéro du panneau (`panel_reset_social_counts`) efface aussi les compteurs donnés du serveur.
- **Vie privée (0027)** : `social_optout` (`/social privacy allow:false` : personne ne peut viser ce membre avec `/interact`) et `social_block` (`/social block|unblock|blocked` : cette personne ne peut ni viser ce membre, ni le demander en mariage ; 100 blocages au plus). Réglages personnels, donc **globaux** comme le mariage, jamais lus ni écrits par le panneau. Un refus et un blocage donnent le **même message** (`target_declined`) : on ne révèle jamais un blocage. Le refus ne concerne que `/interact` ; le blocage vaut aussi pour `/marry propose`. Celui qui se protège peut toujours faire des interactions. Le bouton « rendre » repasse par les mêmes contrôles. `/me forget` efface le refus et les blocages posés par le membre ; ceux qui le visent appartiennent aux autres.
- **Anniversaire de mariage (0027)** : `marriage.anniversary_notified_year`. `app/anniversary-runner.ts` passe toutes les heures : un mariage d'au moins un an dont l'anniversaire (UTC ; le 29 février devient le 28 les années non bissextiles) tombe aujourd'hui ou dans les deux jours précédents reçoit un message privé **pour chacun des deux époux** (`discord/social/anniversary-notifier.ts`, au mieux : des messages privés fermés ne bloquent rien), une seule fois par an. Un envoi qui échoue n'est pas noté et sera retenté dans la fenêtre. Aucune pièce n'est créée (circuit fermé). `/marry status` montre le prochain anniversaire.
- **Aide** : `/bot help` liste les commandes que l'on peut utiliser **ici** (groupes `directMessages` en message privé, sinon selon le rôle), en réponse privée.
- **GIF** : l'image vient de nekos.best (`shared/nekos-best.ts`, délai de 3 s, https seulement) et/ou des GIF du serveur (`social_gif`, https, 300 caractères, 10 par action). Avec des GIF du serveur, le choix est une pièce à pile ou face, ou 100 % GIF du serveur si `custom_gifs_only` ; sans réponse du fournisseur et sans GIF du serveur, une petite liste de secours est utilisée. Une interaction n'échoue donc jamais faute de GIF.
- **Mariage global** : c'est la **seule donnée du bot qui n'est pas rangée par `guild_id`** (un partenaire, valable sur tous les serveurs ; `marriage`, `marriage_member`). Personne ne peut le dissoudre sauf les deux époux (`/marry divorce`, jamais bloqué, même module coupé) ; le panneau ne le lit ni ne le modifie. `marriage_member.member_id` est unique et l'écriture se fait dans une transaction : deux demandes qui se croisent ne produisent qu'un mariage. `/me forget` le supprime. Un serveur peut couper `/marry` chez lui sans toucher aux mariages existants.
- **Circuit fermé** : le bonus quotidien de +10 % pour un membre marié est une source d'effets supplémentaire (`MarriageEffects`) combinée à celle de la boutique par `combineEffects` (les pourcentages en plus s'additionnent) ; il est payé par la réserve du serveur comme un boost de boutique, jamais créé. Il est ignoré là où le mariage est coupé.
- **Discord** : les boutons « rendre » (`components/interact.ts`, espace `ia`) et accepter/refuser (`components/marry.ts`, espace `mr`) sont réservés à la **cible** ; l'acteur, l'action et l'heure sont dans l'identifiant et l'expiration se calcule à la lecture (10 min pour une interaction, 5 min pour une demande). Un bot ne peut pas être ciblé. `/me card` affiche le partenaire.
- **Panneau** (page Social, `0026_panel_social.sql`) : `panel_social` (réglages, compteurs reçus et GIF par action), `panel_social_members` (compteurs par membre), et les écritures `panel_set_social_settings`, `panel_set_social_action`, `panel_set_social_gif`, `panel_reset_social_counts` (tout le serveur, un membre ou une action). Valeurs revalidées en SQL, écritures journalisées avec leur auteur. Aucune de ces fonctions ne touche aux tables du mariage.

## Communauté : suggestions, vocaux temporaires, journal du serveur, événements aléatoires

`domain/community` : `CommunityService` au-dessus d'un `CommunityStore` (migration `0028_community.sql`). Trois outils, **tous coupés par défaut**, réglés depuis la page « Community » du panneau (`panel_community`, `panel_set_suggestions`, `panel_set_temp_voice`, `panel_set_message_log` : valeurs revalidées en SQL, écritures journalisées dans `audit_event` avec leur auteur). Le bot lit les trois tables de réglages (cache de 10 s) ; le panneau ne lit jamais les suggestions.

- **Salons proposés au panneau** : `guild_channel` (salons textuels où le bot peut écrire) et `guild_voice_channel` (vocaux visibles, **vide si le bot n'a pas « Gérer les salons » et « Déplacer des membres »** : le panneau ne propose rien qui ne pourrait pas marcher). Les vocaux créés par le bot (`temp_voice`) sont exclus de la liste et ne peuvent pas devenir le salon d'origine.
- **Suggestions** (`/suggestion send`) : le texte (10 à 1000 caractères) est publié par le bot dans le salon choisi, **sans le nom de l'auteur**, avec les réactions pouce levé et pouce baissé ; la réponse à l'auteur est privée. `suggestion` garde `author_id` côté bot seulement (délai de 5 min entre deux envois, retrouver un abus) : il n'est montré à personne, ni dans Discord ni dans le panneau (qui ne voit que le nombre des 30 derniers jours). **Le texte n'est jamais conservé** (il vit dans le message Discord). Purge à 30 jours (`app/background-jobs.ts`), `/me forget` efface l'auteur. Un vote par membre et pas pour sa propre suggestion : `message-reaction-add` retire l'autre vote, ou le vote de l'auteur (`discord/community/suggestion-votes.ts`), sans effet sur les autres messages ni les autres réactions.
- **Vocaux temporaires** (`discord/community/temp-voice.ts`, branché sur `voiceStateUpdate`) : entrer dans le salon d'origine crée un vocal au nom du membre (`{user}` du modèle, 50 caractères au plus, limite 0 à 99) dans la même catégorie et l'y déplace ; le propriétaire reçoit « Gérer le salon » et « Déplacer des membres » **sur ce salon seulement**. Un membre n'a qu'un vocal à la fois (il est ramené au sien), le vocal disparaît quand plus aucun humain n'y est (un bot de musique ne le garde pas en vie), même si le module a été coupé depuis. `temp_voice` le suit : balayage au démarrage (`ready`), oubli à la suppression du salon (`channelDelete`) ou au départ du serveur. Le suivi est écrit avant le déplacement : un arrêt entre les deux laisse un salon que le balayage retrouve.
- **Journal du serveur** (migration `0029_server_log.sql`, même table `message_log_settings` et même fonction `panel_set_message_log` que le journal de messages dont il est issu) : un salon et **sept catégories** cochées dans le panneau (suppressions et modifications de messages, arrivées et départs de membres, vocal, rôles, salons, emojis). Seuls les messages passent par la mémoire (ci-dessous) ; tout le reste (`discord/community/server-log.ts`, comparaisons dans `log-diff.ts`, salon et filtre de catégorie dans `log-channel.ts`) est publié dans le salon puis **oublié** : rien en base, rien en mémoire. Chaque événement d'un handler existant l'appelle sans l'attendre et sans jamais le faire échouer (`guarded`). Vocaux : connexion, déconnexion, changement de salon (les bots et les simples coupures de micro sont ignorés) ; rôles : créé, modifié (nom, couleur, affichage, mention, permissions ajoutées et retirées en français ; un simple déplacement dans la liste n'est pas publié), supprimé, donné ou retiré à un membre ; salons : créé, supprimé, modifié (nom, catégorie, sujet, mode lent, débit, limite, règles de permissions une par une ; un déplacement seul n'est pas publié) ; **les vocaux temporaires créés par le bot ne sont jamais annoncés** (`tempVoiceBusy` à la création, `temp_voice` à la suppression). Il faut l'intention `GuildExpressions` pour les emojis. Le journal ne dit pas **qui** a agi (il faudrait le journal d'audit de Discord).
- **Journal de messages** (`discord/community/message-log.ts`, événements `messageCreate`, `messageUpdate`, `messageDelete`, `messageDeleteBulk`) : suppressions et modifications (avant et après) publiées dans le salon choisi, au choix l'un ou l'autre. **Exception à « le contenu d'un message n'est jamais conservé »** : le contenu est gardé dans `MessageCache`, en **mémoire du processus seulement**, jamais en base, **uniquement pour les serveurs qui ont ouvert le journal**, 1000 messages par serveur et 24 h au plus, **pièces jointes comprises** : si les suppressions sont journalisées, le bot télécharge en arrière-plan celles du CDN de Discord (8 Mo au plus chacune et par message, 64 Mo au total tous serveurs, les plus anciennes oubliées d'abord) et les **renvoie** avec le message supprimé (images affichées, autres fichiers joints) ; une pièce trop grosse, perdue ou pas encore téléchargée est listée avec son lien ; il disparaît au redémarrage, à la suppression du message, quand le journal est fermé (au message suivant) et par `/me forget`. Un message antérieur au journal est journalisé sans son contenu (modification) ou pas du tout (suppression que Discord ne détaille pas). Ni les bots, ni le salon du journal lui-même ne sont journalisés. Le journal ne dit pas **qui** a supprimé (il faudrait le journal d'audit de Discord).
- **Événements aléatoires** (migration `0031_random_events.sql`, `random_event_settings`, page « Random events » du panneau, `panel_random_events` / `panel_set_random_events`) : coupés par défaut. Un salon, un délai moyen (15 à 1 440 minutes, chaque événement tombe entre 75 et 125 % du délai après le précédent ; le premier, après 50 à 100 % du délai, jamais au démarrage), les genres autorisés et deux gains (pièces 10 à 5 000, XP 10 à 500). Genres : **pluie de pièces** et **pluie d'XP** (bouton « Ramasser » ouvert à tous, `ComponentHandler.anyone` ; le premier qui clique gagne), **défi de calcul** (le premier qui écrit la bonne réponse dans le salon), **pendu** (lettres ou mot entier, 6 erreurs, les lettres et mots sont lus puis oubliés). Un défi paie les pièces et la moitié (calcul) ou la totalité (pendu) de l'XP. L'état d'un événement vit **en mémoire** (`domain/community/event-board.ts`, un seul par serveur, `EventBoard.close` synchrone désigne l'unique gagnant, 2 à 5 minutes de vie) : rien n'est écrit pendant l'événement, seulement le gain du gagnant. **Circuit fermé** : les pièces sont payées par `EconomyService.eventReward`, sur le **budget des salaires du jour** (`paySalary`, raison `salary:event`) : jamais plus que ce qu'il en reste ni que la réserve, donc aucune pièce créée et un jour d'événements ne vide pas la réserve ; budget épuisé, le gagnant le lit (« Rien cette fois ») et l'XP est quand même versée. **XP** : `member_xp` (par serveur, plafonnée à 10⁹, niveau = ⌊√(XP ÷ 100)⌋), vue par `/me xp`, effacée par `/me forget`. Passage toutes les 30 s (`app/background-jobs.ts`, `discord/community/random-events.ts`).
- **Messages des mentions** : tout est publié avec `allowedMentions: { parse: [] }` (`ui/replies.ts` `post`) : un texte de suggestion ou un message cité ne notifie jamais personne.

## Design des réponses (Components V2)

Toute réponse du bot est un **message Components V2** : un `Container` à couleur d'accent qui contient texte, sections, galerie d'images, séparateurs et contrôles. Un message V2 n'accepte ni `content` ni embed (drapeau `IS_COMPONENTS_V2`, irréversible sur un message) ; tout passe donc par des composants. Les commandes décrivent le contenu ; le style est décidé à un seul endroit, `discord/ui/`.

| Fichier | Rôle |
| --- | --- |
| `ui/theme.ts` | Nom du bot, couleurs sémantiques, **catégories** (général, économie, suivi, profil, administration) avec leur couleur, médailles du podium |
| `ui/panels.ts` | `createPanel` (seul constructeur de messages) et `successPanel` / `warningPanel` / `errorPanel` / `infoPanel` |
| `ui/controls.ts` | `button`, `buttonRow`, `selectRow` : un style de bouton par intention (principal, neutre, succès, danger) |
| `ui/blocks.ts` | Blocs de texte : `keyValue`, `bullets`, `ranking` (médailles), `codeBlock` |
| `ui/replies.ts` | `respond`, `respondPrivately`, `update` : seuls points d'envoi, gèrent réponse neuve, différée ou déjà envoyée |

Composants V2 utilisés : **Container** (couleur d'accent), **Section** avec vignette (avatar en en-tête) ou avec **bouton en accessoire** (lignes du solde), **Text Display** (Markdown, sous-titres `-#` en pied de page), **Separator**, **Media Gallery** (avatars, carte `/me card`), **Action Row** avec **boutons** et **menu de choix**, et une **modale** composée de `Label`, d'un menu et d'un champ de saisie.

Règles de cohérence :
- une catégorie fixe la couleur d'accent ; un ton (succès, avertissement, erreur) la remplace ;
- **pas d'emoji décoratif** : la hiérarchie vient de la typographie, pas de pictogrammes (seules les médailles du podium en sont, et un test le vérifie) ;
- l'en-tête est `-# nom du membre` puis `## Titre` ; chaque champ est un libellé en petites capitales grises (`-# LIBELLÉ`) suivi de sa valeur, tous empilés dans un seul bloc ;
- les nombres sont en gras devant leur nom (`**12** messages  ·  **4** caractères`) ; la monnaie s'écrit « pièces » ;
- l'avatar n'apparaît en vignette que là où il a un sens (profil, `/me stats`, `/info user`), pas sur chaque réponse ;
- le pied de page est toujours « Sakutina · Catégorie · complément » ; les données qui changent ajoutent un horodatage relatif ;
- les erreurs, les données sensibles (`/me stats`, `/economy history`, `/economy balance`, administration) et les refus sont **privés** ;
- les durées sont des horodatages Discord (`<t:…:R>`), affichés dans le fuseau de chaque lecteur ;
- le texte d'un message est borné à 4 000 caractères (limite prudente : la documentation consultée ne chiffre pas ce plafond) et 40 composants.

### Interactions : boutons, menus, modales

`discord/components/` gère ce que l'utilisateur actionne. L'identifiant d'un composant est `espace:action:propriétaire:arguments…` (`custom-id.ts`) : le **propriétaire** est celui qui a lancé la commande, et l'**état de la vue** (page, période, cible) voyage dans les arguments, donc le bot ne garde rien en mémoire entre deux clics. Le routeur (`events/interaction-create.ts`) vérifie le serveur et le propriétaire avant d'appeler le gestionnaire de l'espace de noms ; un autre utilisateur reçoit un refus privé.

| Espace | Commande | Contrôles |
| --- | --- | --- |
| `lb` | `/server leaderboard` | menu de classement, boutons de période (1 / 7 / 30 j) |
| `st` | `/me stats`, `/phaethon activity` | boutons de période (7 / 30 j) |
| `hi` | `/economy history` | pagination « Précédent » / « Suivant » |
| `ba` | `/economy balance` | « Tout déposer », « Tout retirer », modale « Montant précis… » |
| `fg` | `/me forget` | confirmation « Effacer mes données » / « Annuler » |

Sécurité des contrôles : les droits sont **revérifiés à chaque clic** (jamais déduits de l'identifiant) ; un administrateur qui choisit un classement d'activité depuis un message public reçoit la réponse **en privé** au lieu d'écraser le message public ; l'historique affiché est toujours celui du propriétaire ; un refus économique n'altère pas le message.

`test/architecture.test.ts` impose la règle : aucun fichier de `discord/` ne répond sans passer par `ui/replies.ts`, n'envoie de texte brut, n'utilise d'embed, ne fixe de couleur ni ne fabrique un identifiant de routage à la main.

## Commandes et événements Discord

`discord/commands/index.ts` est l'unique liste de commandes, rangées en **sections** : `/economy`, `/me`, `/info`, `/server`, `/phaethon`. Discord ne publie que ces 5 commandes de premier niveau ; chaque commande du code est une **sous-commande** (`/economy balance`). Un groupe (`CommandGroup`) donne son nom et sa description ; ses `commands` sont les sous-commandes. Le rôle minimal se règle **par sous-commande** (le routeur lit `interaction.options.getSubcommand()`), si bien qu'une section mêle sans problème membres et administrateurs. Discord limite une commande à 25 sous-commandes : `applicationCommands()` scinde seul un groupe plus grand en `/casino`, `/casino2`… sans rien changer d'autre. Ajouter une section = un groupe dans `groups` (la boutique en ajoute trois : `/shop`, `/player`, `/shop-admin`). `discord/events/index.ts` est la liste des événements. Une commande = `{ definition, requiredRole, execute }`, où `definition` est un `SlashCommandSubcommandBuilder` ; un événement = `{ name, once?, execute }`, créé avec `defineEvent` pour typer ses arguments. `discord/events/interaction-create.ts` contrôle le serveur puis le rôle (`domain/permissions`) avant d'exécuter la commande. Ajouter une commande ou un événement = un fichier + une ligne dans son index. Le bot n'a jamais besoin de la permission `Administrator`.

Attention : `scripts/register-commands.ts` publie réellement les commandes sur le serveur configuré dès qu'il est exécuté ou importé.

## Rust : cartes de profil

`/me card` génère un PNG (avatar rond, nom, activité, solde) avec l'addon `packages/native`. Flux : la commande lit l'activité et le compte du demandeur, télécharge son avatar (`shared/fetch-bytes.ts` : délai de 3 s, 1 Mo maximum, `null` au moindre problème), `discord/commands/profile/profile-card-content.ts` décide du contenu, puis l'addon dessine hors du thread principal (`AsyncTask`). La commande répond en différé (`deferReply`) car avatar + rendu peuvent dépasser les 3 s de Discord.

Mode dégradé : `loadNativeAddon()` ne lève jamais. Sans addon compilé, `HandlerContext.cardRenderer` vaut `null`, le bot démarre avec un avertissement et `/me card` répond que la génération d'images est indisponible. Une carte ne montre que l'activité du demandeur : celle des autres membres reste réservée aux administrateurs.

Le `Dockerfile` compile l'addon dans une étape Rust dédiée ; la CI exécute `cargo clippy`, `cargo test` puis compile l'addon avant les tests du bot pour que les tests natifs ne soient pas ignorés.

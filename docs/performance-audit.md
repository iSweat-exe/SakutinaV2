# Audit de charge : à partir de quelle activité le bot ralentit-il ?

Simulation mesurée du bot réel (mêmes gestionnaires `interactionCreate` et `messageCreate`, mêmes services, mêmes dépôts Drizzle, même pool `postgres-js` de 5 connexions, vraies migrations) contre un vrai PostgreSQL 16, avec une latence réseau injectée entre le bot et la base. Seul Discord est simulé (interactions et messages factices, réponses REST à ~70 ms, délai de 3 s appliqué : une première réponse tardive échoue comme chez Discord).

Le code du banc d'essai est dans [`apps/bot/test/load/`](../apps/bot/test/load) (hors `bun test`). Rien du code de production n'a été modifié.

## Ce qu'il faut retenir

1. **Le goulot est le réseau vers la base, pas le CPU.** Chaque action fait *plusieurs allers-retours séquentiels* ; le pool de 5 connexions plafonne donc le débit à environ `5 / latence` allers-retours par seconde. Le CPU reste entre 10 et 45 % d'un cœur au moment de l'effondrement, et le délai de la boucle d'événements reste sous 80 ms.
2. **Plafond actuel** (mélange « 1 commande pour 11 messages », 30 serveurs, tâches de fond actives) :

   | Latence bot ↔ base | Allers-retours/s max | Événements/s tenus (≈ commandes + messages) | Premier effondrement |
   | --- | --- | --- | --- |
   | 2 ms (même zone) | ~1 000 | ~100–150 | 190/s : 15 % des commandes dépassent 3 s ; 290/s : 91 % |
   | 10 ms | ~300 | ~24–35 | 48/s : 49 % > 3 s ; 96/s : 100 % |
   | 30 ms | ~115 | ~12 | 18/s : 78 % > 3 s |

   Le facteur est quasi proportionnel à `1/latence`. La latence réelle de production n'est pas mesurable depuis cette session : à vérifier (`bun run doctor --online`, ou chronométrer un `SELECT 1` depuis Render).
3. **Trois défauts de conception font tomber le bot bien avant ce plafond** (détail plus bas) : le vidage de la progression coûte 7 allers-retours *par membre actif* et bloque `/me quests` ; l'XP d'un message coûte 7 allers-retours ; toute transaction économique garde la caisse du serveur verrouillée pendant 7 à 13 allers-retours.
4. **Un seul serveur chargé peut mettre tous les autres à terre** : les attentes de verrou occupent les 5 connexions du pool.

## Méthode

| Élément | Choix |
| --- | --- |
| Base | PostgreSQL 16 local, schéma des vraies migrations, `fsync` coupé |
| Réseau | Proxy TCP qui retarde chaque sens de `RTT/2` et compte les allers-retours (messages `Sync` du protocole) |
| Bot | `composeCore/Activity/Phaethon/Moderation/Economy/Community/Progress` : la composition de production, sans connexion Discord |
| Trafic | Arrivées de Poisson (pics et creux), membres tirés selon une loi de Zipf (quelques gros joueurs, longue traîne), 30 serveurs de 500 membres, un mélange de 30 commandes pondéré, 11 messages pour 1 commande, 1/12 des commandes réservées aux administrateurs |
| Tâches de fond | Vidage activité + Phaéthon (60 s), vidage progression (60 s), relevé du panneau (5 s), comme `app/background-jobs.ts` |
| Mesures | Délai avant première réponse (limite Discord : 3 s), part > 3 s, latence de la boucle d'événements, CPU, mémoire, allers-retours/s, sessions bloquées sur un verrou (`pg_stat_activity`), arriéré de requêtes en cours |

Limites : base locale (pas de TLS, pas de pooler Supavisor, CPU plus généreux que le palier gratuit de Supabase), pas de passerelle discord.js réelle (son analyse JSON s'ajoute au CPU), pas de limitation CPU Render (0,1 vCPU en gratuit). Les chiffres de capacité sont donc plutôt **optimistes** ; les *rapports* entre scénarios et les causes sont fiables.

## Coût d'une action (latence nulle, requêtes comptées)

| Action | Allers-retours | Remarque |
| --- | --- | --- |
| Message d'un membre (XP) | 7 (0 pendant la minute de délai) | `gainXp` (transaction : 2 upserts), puis `claimLevels` (seconde transaction) |
| `/economy balance`, `history`, `me xp` | 1 | |
| `/me stats`, `shop view`, `quests` | 3–4 | `quests` et `achievements` : voir « vidage de la progression » |
| `/market view` | 7 | |
| `/economy work` | 15 | dont 7 sous le verrou de la caisse du serveur |
| `/economy daily` | 16 | |
| `/economy pay`, `deposit`, `withdraw` | 12–14 | |
| `/casino slots`, `coinflip`, `dice`, `wheel`, `plinko`, `roulette` | 22–23 | une lecture des caisses en transaction (5), puis la mise (17) |
| `/phaethon profile` | 12 + 1 appel REST `members.fetch` | |

À 10 ms de latence, un pari de casino prend donc ≈ 250 ms de réseau avant même la réponse ; à 100 ms de latence (base dans une autre région) il dépasse 2,3 s à lui seul.

## Constats, du plus grave au moins grave

### 1. Le vidage de la progression ne finit jamais, et bloque deux commandes

`ProgressService.flush()` écrit membre par membre, en séquence : **7 allers-retours par membre actif** (mesuré en régime établi ; ~30 la première fois, à cause du succès « premier message » payé en pièces). 

| Membres actifs dans la minute | Vidage à 10 ms |
| --- | --- |
| 25 | 3,5 s |
| 100 | 13,7 s |
| 300 | 41 s |
| ~440 | 60 s : plus de marge |

Au-delà, le job de 60 s ne se termine plus. Pire, `questBoard`, `jobBoard` et `achievementBoard` (`/me quests`, `/me job`, `/me achievements`) appellent `flush()` **avant de lire** : le premier joueur qui tape la commande attend tout le vidage (mesuré : 50 à 160 s) et chaque appel garde une connexion du pool pendant ce temps. Quelques joueurs qui spamment `/me quests` suffisent à occuper les 5 connexions.

### 2. L'XP d'un message : 7 allers-retours pour une écriture

`awardAutoXp` → `grantXp` ouvre deux transactions (`begin`, upsert `member_xp`, upsert `xp_hourly`, `commit`, puis `begin`, `select … for update`, `commit`). C'est 80 à 90 % des allers-retours d'un serveur qui discute : à 10 ms, ≈ 40 messages XP-éligibles par seconde saturent le pool, avant toute commande. Le délai par membre (60 s) limite déjà les gains, mais une communauté a beaucoup de membres *différents* qui écrivent de temps en temps : presque chaque message est éligible.

### 3. Une caisse de serveur verrouillée pendant toute une transaction

Toute opération économique fait `begin`, puis 5 requêtes, `select … for update` sur `guild_treasury`, **puis encore 7 à 13 requêtes** (écritures du compte, du grand livre, des caisses, des bougies de marché) avant `commit`. Le verrou est tenu `(nombre de requêtes après le verrou) × latence` : ~100 ms à 10 ms, soit **~7 paris/s au maximum par serveur**, quel que soit le nombre de joueurs.

Mesure directe (40 joueurs, un serveur, 11 requêtes par transaction contre une fonction SQL à un aller-retour) :

| Latence | Transaction actuelle | Un seul appel serveur |
| --- | --- | --- |
| 2 ms | 42 paris/s (p95 1,2 s) | 1 540 paris/s (p95 32 ms) |
| 10 ms | 14,5 paris/s (p95 4,0 s) | 435 paris/s (p95 101 ms) |
| 30 ms | 7,7 paris/s (p95 11 s) | 159 paris/s (p95 265 ms) |

En simulation complète (un serveur, commandes économie + casino) : 5/s tient (p95 1,4 s), **10/s s'effondre** (71 % > 3 s, 4 connexions sur 5 en attente de verrou). 

### 4. Rayon d'impact : un serveur chaud fait tomber les autres

Avec un serveur qui dépasse son plafond (14 commandes économie/s) et 9 serveurs calmes : les commandes des serveurs calmes passent de **p95 0,6 s à 95 % au-delà de 3 s**. Les transactions du serveur chaud attendent leur verrou *en tenant une connexion* ; le pool de 5 est vite épuisé, et toute requête de n'importe quel serveur (réglages, XP, lectures) attend derrière.

Même mécanisme pour un « giveaway » : 300 `/daily` en 2 s sur un serveur → 88 % de ces commandes échouent (p95 25 s), et le trafic normal qui suit reste à 100 % > 3 s pendant les 10 s suivantes.

### 5. Les commandes qui touchent la base répondent après leurs requêtes

Seules ~30 des 113 commandes appellent `deferReply` (les 24 `/interact`, les 2 `/nsfw`, `me card`, `marry propose`, `lockdown`, `unlock`) : ce sont les seules à pouvoir dépasser 3 s. Toutes les autres, dont toute l'économie, le casino et les statistiques, répondent *après* leurs requêtes : quand le pool est saturé, l'utilisateur voit « L'application ne répond plus » alors que **la transaction est quand même validée** (mise débitée, travail payé). Il relance la commande : nouvelle interaction, nouvelle clé d'idempotence, donc double débit, et la charge augmente (tempête de relances).

### 6. Aucun garde-fou contre la surcharge

- Pas de plafond de concurrence sur les gestionnaires de messages et de commandes ; l'arriéré croît sans limite (~10–15 Ko par événement en attente). Sous surcharge soutenue, l'estimation est d'environ 3 à 10 minutes avant d'atteindre les 512 Mo du palier gratuit de Render (mémoire observée : 86 → 211 Mo pour 7 800 requêtes en attente). Un redémarrage perd en plus les compteurs d'activité pas encore écrits (au plus une minute).
- Pas de `statement_timeout`, `lock_timeout` ni `connect_timeout` : une requête bloquée garde sa connexion indéfiniment.
- Pas de limite par membre : un même joueur peut lancer des dizaines de commandes lourdes en parallèle.

### 7. Constats secondaires

- **Relevé du panneau (5 s)** : ~4 requêtes toutes les 5 s, négligeable seul, mais sous charge il attend en file (moyenne 0,45 s, jusqu'à 29 s) ; c'est un bon indicateur de santé du pool.
- **Réglages en cache (10 s)** : quatre caches (serveur, progression, communauté, outils), sans fusion des lectures simultanées : ~0,4 requête/s par serveur actif en régime établi, plus des rafales à l'expiration. Peu coûteux, mais gratuit à supprimer.
- **Tables de l'Activity** : `walletSyncMs = 3 s` relit le portefeuille de *chaque* joueur connecté (13 lectures/s pour 40 joueurs, 130/s pour 400) alors que `observeEconomy` signale déjà chaque écriture. Une salle de 8 joueurs coûte ~16 Ko par arrivée en diffusions complètes de l'état. Les réactions emoji sont légères (46 octets).
- **Volume de données** : avec un serveur de 10 000 membres et 30 jours d'activité (300 000 lignes), les lectures lourdes (`server stats`, `leaderboard`, `inactive`, Phaéthon) restent entre 70 et 150 ms sur la base locale : ce n'est pas le goulot.
- **CPU** : les gestionnaires seuls coûtent ~24 µs par message et 180–630 µs par commande (capacité théorique de plusieurs milliers d'événements/s par cœur). Le coût réel vient du pilote de base, de l'analyse discord.js et du TLS ; le simulateur mesure ~0,35 cœur à ~870 allers-retours/s en comptant le proxy. Sur Render gratuit (0,1 vCPU), le CPU serait un second plafond du même ordre que le pool (non vérifié ici).

## Corrections proposées, classées par gain

| # | Correction | Effet mesuré ou calculé | Effort |
| --- | --- | --- | --- |
| 1 | Pool configurable et plus grand (`DATABASE_POOL_MAX`, 10–15) avec `connect_timeout`, `statement_timeout` et `lock_timeout` de quelques secondes | À 10 ms : plafond ×3–4 (de ~24 à ~100 événements/s ; allers-retours 300 → 870/s, mesuré avec un pool de 15). Les attentes de verrou échouent vite au lieu d'épuiser le pool. Vérifier la limite du pooler Supabase | Quelques lignes (`database/postgres/connection.ts`) |
| 2 | Supprimer `flush()` des commandes : lire les compteurs en base **plus** le tampon en mémoire (ou ne vider que le membre concerné) | `/me quests`, `job`, `achievements` : de 50–160 s à ~4 allers-retours ; fin de la saturation du pool par ces commandes | Faible |
| 3 | Vidage de la progression par lots (un `INSERT … SELECT unnest(…)` par table pour tout le lot ; détail des quêtes et métiers seulement pour les membres concernés) | 7 allers-retours par membre → ~6 par lot : 300 membres de 41 s à moins d'une seconde | Moyen |
| 4 | XP d'un message : une seule requête (`INSERT … ON CONFLICT … RETURNING xp, rewarded_level`, seconde transaction seulement si un niveau est franchi), ou écriture différée par minute comme l'activité | 7 → 1 aller-retour (ou ≈ 0) ; 80 à 90 % du trafic base d'un serveur bavard disparaît | Moyen |
| 5 | Opérations économiques en une fonction SQL (ou au moins : un seul `select … for update` groupé, créations de lignes à l'inscription du serveur, lecture des caisses dans la même transaction, bougies et `casino_entry` hors de la section verrouillée) | Un serveur : 14 → 435 paris/s à 10 ms ; verrou tenu ~1 ms au lieu de ~100 ms ; plus d'effet sur les autres serveurs | Plus lourd : migrations, tests de règles, `bun run new migration` |
| 6 | Réponse immédiate : minuteur de 2 s qui appelle `deferReply` si rien n'est parti, et déclaration par commande si sa réponse est privée ou publique | Plus d'échec visible « L'application ne répond plus » ; plus de relance sur une transaction déjà validée | Moyen (attention aux réponses privées après un accusé public) |
| 7 | Limiteur de concurrence : gestionnaire de messages borné (XP abandonnée si saturé, jamais le message), au plus 1–2 commandes économiques en vol par membre, plafond de commandes lourdes par serveur | Mémoire bornée, pas de tempête de relances, un serveur ne peut plus affamer les autres | Moyen |
| 8 | Une file de lecture par clé pour les réglages (promesse partagée) et invalidation depuis le relevé du panneau | Suppression des rafales à l'expiration ; réglages à jour sans attendre 10 s | Faible |
| 9 | Tables : remplacer le relevé des portefeuilles toutes les 3 s par l'écoute de `observeEconomy` | De N/3 lectures/s à ~0 hors action | Faible |
| 10 | Mesure en continu : latence `SELECT 1`, attente du pool, p95 du délai avant réponse, arriéré, exposés dans `/server health` et `/api/v1/health` | Voir la saturation avant les joueurs | Faible |

Ordre conseillé : **2 → 1 → 4 → 3 → 8 → 7 → 5 → 6**. Les trois premiers suppriment les stalls de plusieurs minutes et multiplient la marge par ~4 sans toucher aux règles économiques ; le 5 est le seul à changer la sémantique des transactions et demande les tests de non-régression du grand livre.

## Corrections appliquées (version 0.25.1) et nouvelles mesures

| # | Correction | État |
| --- | --- | --- |
| 1 | `DATABASE_POOL_MAX` (10 par défaut, 1 à 50), `connect_timeout` de 10 s, renouvellement des connexions toutes les 30 min | Fait. `statement_timeout` et `lock_timeout` ne sont pas posés : le pooler Supabase en mode transaction n'accepte pas forcément ces paramètres au démarrage de la connexion |
| 2 | Les commandes `/me quests`, `/me job`, `/me achievements` n'écrivent que les compteurs de leur membre (`flushMember`) | Fait |
| 3 | Vidage de la progression par serveur, en quelques requêtes pour tout le lot (`addStatsMany`, `unlocksOfMany`, `assignQuestsMany`, `advanceQuestsMany`, `contributeMany`, `jobsOfMany`) | Fait, comparé aux écritures une à une sur PGlite |
| 4 | XP d'un message en une seule requête (CTE) ; la réservation de niveau n'a lieu que si un niveau est franchi | Fait |
| 5 | Économie : verrouillage du compte, clé d'idempotence et caisses dans un seul aller-retour ; écritures du compte, du grand livre, des caisses et des bougies envoyées ensemble | Fait (ordre des verrous inchangé : compte, réserve, casino). Une fonction SQL complète n'est pas possible tant que les règles `mutate` sont en TypeScript |
| 6 | Accusé automatique (`deferReply` privé) d'une commande qui n'a pas répondu après 2 s | Fait pour les commandes ; pas pour les boutons, dont la réponse dépend du type d'accusé |
| 7 | Au plus 3 commandes simultanées par membre (refus avec un message), XP des messages abandonnée au-delà de 40 traitements simultanés | Fait |
| 8 | Une seule lecture partagée par clé quand plusieurs demandes arrivent en même temps sur un réglage expiré (`TtlCache`) | Fait ; l'invalidation depuis le relevé du panneau reste à faire |
| 9 | Tables : le portefeuille est poussé par `observeEconomy` ; la relecture périodique passe de 3 s à 60 s (filet de sécurité) | Fait |
| 10 | `/server health` et `/api/v1/health` : p95 du temps de traitement des 200 dernières commandes et nombre de refus « trop de commandes » | Fait ; latence `SELECT 1` et attente du pool restent à faire |

Mesures après correction (même banc, PostgreSQL local, latence 10 ms, 30 serveurs, pool de 10) :

| Scénario | Avant (pool de 5) | Après |
| --- | --- | --- |
| Commandes + discussion, 96 événements/s | 100 % de réponses au-delà de 3 s | p95 de 398 ms, 0 % au-delà de 3 s, 0 échec |
| Discussion seule, 160 messages/s | 150 requêtes/s de base saturées | 180 requêtes/s, aucun message en retard |
| Un serveur chaud, 10 commandes économie/casino par seconde | 71 % au-delà de 3 s | p95 de 2,1 s, 0 % au-delà de 3 s |
| Un serveur chaud, 20 commandes/s | saturé | toujours saturé : un serveur ne dépasse pas ≈ 8 transactions économiques/s (la réserve est verrouillée par chacune) |

Reste à faire pour aller plus loin sur un serveur très actif : réduire encore le nombre d'allers-retours de la section verrouillée (fonction SQL), et mesurer sur le vrai pooler Supabase, dont la limite de connexions borne la taille utile du pool.

## Rejouer les mesures

Prérequis : un PostgreSQL local (ici 16, port 55432, base `sakutina`) avec le schéma `auth` factice de `test/support/fake-supabase.ts` (les migrations en dépendent), puis, depuis `apps/bot` :

```bash
bun test/load/profile.ts 5                 # allers-retours et durée de chaque commande, latence 5 ms
bun test/load/simulate.ts commands 10      # montée en charge : mélange commandes + discussion, latence 10 ms
bun test/load/simulate.ts chat 10          # discussion seule
bun test/load/simulate.ts hot-guild 10     # un seul serveur, économie + casino
bun test/load/simulate.ts blast 10         # un serveur chaud contre neuf calmes
bun test/load/simulate.ts spike 10         # 300 /daily en 2 s
bun test/load/simulate.ts peak-day 10      # une journée comprimée (nuit, midi, pic du soir)
bun test/load/flush-bench.ts 10            # coût des vidages périodiques selon le nombre de membres actifs
bun test/load/lock-bench.ts 10 5           # transaction multi-requêtes contre appel unique, sur une seule caisse
bun test/load/queries.ts                   # SQL exact d'un message, d'un work, d'un pari (lit le journal de PostgreSQL)
bun test/load/cpu-bench.ts                 # CPU des gestionnaires seuls
bun test/load/tables-bench.ts 5 8          # tables de l'Activity : octets et lectures de portefeuille
```

`RATES=24,48,96 bun test/load/simulate.ts commands 10` choisit les paliers (arrivées par seconde, 20 s chacun) ; `DIRECT=1` contourne le proxy de latence.

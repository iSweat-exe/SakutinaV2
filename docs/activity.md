# Activity Discord : casino à plusieurs et mode Aventure

Une Activity est une web app que Discord ouvre dans une iframe, au-dessus d'un salon vocal. Ici : des tables de casino
partagées (blackjack d'abord), avec les pièces du bot, et le mode **Aventure** (le compte du joueur en interface graphique).

## Accueil : Casino ou Aventure

L'Activity s'ouvre sur un **menu** (`features/home-menu/`, `app/mode-root.tsx`) qui demande au joueur ce qu'il veut faire :

| Mode | Contenu | Réseau |
| --- | --- | --- |
| **Casino** | Le mode historique : le salon (vote), les tables et les jeux (voir plus bas). `app/game-root.tsx` | WebSocket `/ws` (une table par salon vocal) |
| **Aventure** | Daily, travail, quêtes, métiers (ferme, pêche), boutique, inventaire, bourse : le même compte que les commandes, sans slash command (`features/adventure/`, voir « Mode Aventure ») | HTTP `POST /api/activity/adventure` |

« Aventure » est le nom du second mode (le brief disait « Histoire ») : le mode ne raconte pas d'histoire, il fait *vivre son compte*
(gagner, jouer un métier, dépenser, investir) ; le nom reste valable quand s'y ajouteront des activités. Chaque mode a un bouton
« Accueil » qui revient au menu. Quitter le casino ferme son WebSocket (le joueur quitte la table du salon) ; Aventure n'ouvre aucun socket.
Le badge de version (`app/version-badge.tsx`, dans `Stage`) reste visible dans les trois écrans.

## Séparation (à respecter)

| Zone | Rôle | Peut importer |
| --- | --- | --- |
| `apps/activity/` | Interface seule (Vite + React + SDK Discord), servie en fichiers statiques | `@sakutina/activity-protocol` uniquement. **Jamais** `apps/bot`. |
| `packages/activity-protocol/` | Types des messages entre l'interface et le serveur (`index.ts` : tables, `adventure.ts` : mode Aventure). Aucun code exécutable, aucune dépendance | rien |
| `apps/bot/src/adventure/` | Serveur du mode Aventure : une action = un appel au service que la commande appelle | `domain/`, `shared/`, le protocole. Ni `discord.js`, ni `discord/`, `database/`, `http/`, `tables/`, `app/` (`architecture.test.ts`). |
| `apps/bot/src/tables/` | Serveur de tables : état en mémoire, vue par joueur, WebSocket | `domain/`, `shared/`, le protocole. Ni `discord.js`, ni base, ni `http/`, ni `app/` (`architecture.test.ts`). |
| `apps/bot/src/domain/casino/` | Règles du jeu, **partagées avec le solo** (`blackjack.ts`) ; `blackjack-table.ts` est le moteur multi-mains pur | rien d'extérieur |

`app/` assemble le tout au démarrage ; `http/` ne fait que passer les requêtes. L'argent passe uniquement par
`EconomyService` (grand livre, atomique), jamais par l'interface. Le nom `tables/` évite la confusion avec
`domain/activity/` (les compteurs d'activité des membres).

## Règles de confiance

- Le client envoie des **intentions** (`ClientMessage` : voter, s'asseoir, miser, tirer, rester, doubler, réagir). Le serveur décide.
- Le serveur ne donne jamais le jeu restant ni la carte cachée du croupier (`tables/table-view.ts`, testé).
- Les jeux ont les mêmes tirages et limites que le bot (`assertPlayable`, `WORST_NET`) : aucun avantage côté web.
- Le Client Secret Discord n'existe que dans l'environnement du serveur (Render), jamais dans le navigateur.

## Mode Aventure

Le joueur gère son compte sur le serveur sans slash command. **Aucune règle n'est dans l'interface ni dans `adventure/`** : chaque
action appelle le service que la commande appelle (délais, grand livre, idempotence, plafonds de la réserve compris), pour le
serveur et le membre **du jeton de session** (jamais du corps de la requête, jamais d'un `guildId` choisi par le client).

| Écran | Dossier (`features/adventure/`) | Action (`AdventureAction`) | Service appelé (comme…) |
| --- | --- | --- | --- |
| Accueil (daily, travail, métiers) | `hub/` | `overview`, `daily`, `work` | `EconomyService.daily/work` (`/economy daily`, `/economy work`) |
| Quêtes (lecture seule) | `quests/` | `quests` | `ProgressService.questBoard` (`/me quests`) |
| Métiers : choix, ressources, marché | `jobs/` | `jobs`, `job_unlock`, `job_buy`, `job_sell`, `job_sell_all` | `ProfessionService` (`/job choose`, `/job sell`, `/job inventory`, `/job market`) |
| Ferme | `jobs/farm-screen.tsx` | `job_view`/`job_move` (`farming`) | `FarmingService` (`/job play farming`) |
| Pêche | `jobs/fishing-screen.tsx` | `job_view`/`job_move` (`fishing`) | `FishingService` (`/job play fishing`) |
| Boutique | `shop/` | `shop`, `shop_buy` | `ShopService.buy` (`/shop buy`) + compteur de quêtes `shop_buys` |
| Inventaire | `inventory/` | `inventory`, `inventory_use`, `inventory_sell` | `ShopService.use/sell` (`/player use`, `/shop sell`) |
| Bourse | `market/` | `market`, `market_trade` | `EconomyService.buy/sellShares`, `buy/sellNasdaq` (`/market`) |

**Protocole** (`packages/activity-protocol/src/adventure.ts`) : une seule route, `POST /api/activity/adventure`, en-tête
`Authorization: Bearer <jeton de session>`, corps `{ type, … }` (`AdventureAction`), réponse `{ ok: true, data, balance }` ou
`{ ok: false, error, details? }` (`AdventureErrorCode`). Le portefeuille (`balance`) accompagne chaque réponse : la pastille de
l'interface se met à jour sans appel de plus. Les textes français sont dans l'interface (`shared/failures.ts` pour les refus) ; les
noms de métiers, de ressources et de quêtes sont ceux des messages du bot (`discord/messages/job.ts`, `progress.ts`), injectés par
`app/composition/adventure.ts` : `adventure/` n'importe pas `discord/`.

**Sécurité et robustesse** (`http/activity-server.ts`, `adventure/`) :
- jeton absent, falsifié ou expiré : 401 ; le bot a quitté le serveur : 403 ; corps de plus de 1 Kio : 413 ; corps ou action invalides : 400
  (`adventure/parse.ts` ne retient que les champs attendus, bornes comprises) ;
- limitation de débit **par joueur et par serveur** (`adventure/rate-limit.ts`) : 20 requêtes d'un coup puis 6/s, et pour les actions qui
  changent quelque chose 6 d'un coup puis 1,5/s en plus ; refus 429 avec `Retry-After` ;
- chaque action qui bouge de l'argent porte un `requestId` choisi par le client, qui devient la clé d'idempotence du grand livre
  (`adv:<action>:<membre>:<requestId>`) : un nouvel essai après une coupure réseau (le client réessaie une fois, avec le même
  identifiant) ne paie jamais deux fois, et deux joueurs ne peuvent pas se heurter ;
- aucune donnée de jeu n'est gardée côté `adventure/` hors les minuteurs de pêche ; tout est par `guild_id` (multi-serveur).

**Pêche** : le service ne dort jamais, `adventure/professions/fishing-lines.ts` porte les deux minuteurs (la touche, puis la fin de la
fenêtre, avec les mêmes délais que Discord). L'heure de la touche **n'est jamais envoyée** au navigateur : l'écran interroge
`job_view` toutes les 450 ms tant qu'une ligne est à l'eau (`phase` : `waiting`, puis `biting` avec `remainingMs`), le bouton
« Remonter ! » n'existe qu'une fois la touche faite, et le service refuse une réaction avant la touche, plus rapide qu'un humain ou
après la fenêtre. Une ligne lancée depuis Discord (message public, réaction) n'est pas remontable depuis l'Activity
(`cast_elsewhere`, phase `elsewhere`) : c'est son message qui doit changer. Au redémarrage, les lignes à l'eau sont abandonnées et
l'appât rendu (comme pour Discord, `FishingService.recover`).

**Ajouter un métier à l'interface** : (1) sa définition dans `domain/professions/` et son gestionnaire Discord (voir `/job`) ;
(2) un membre dans `JobAction`, `JobView` et `JobMoveResult` du protocole ; (3) `adventure/professions/<id>.ts` (`view`, `move`) et un
`case` dans `adventure/jobs.ts` ; (4) `features/adventure/jobs/<id>-screen.tsx` et une ligne dans `jobs/job-games.ts`. L'accès,
l'inventaire, la vente et les prix du marché sont déjà communs. **Ajouter un écran** : un dossier dans `features/adventure/`, une ligne
dans `adventure-screens.ts`, une action dans le protocole et un gestionnaire dans `adventure/` (le type `Handlers` oblige à les
écrire tous).

Limites : les écrans lisent leurs données à l'ouverture et après chaque action (pas de poussée serveur, hors le portefeuille renvoyé
à chaque réponse) ; la progression « Jobs » du bot (`/me job`), les cadeaux d'objets, les actions de la boutique réservées aux administrateurs et l'historique
du compte restent aux commandes.

## Écrans du casino (design « Sakutina - Activity Discord »)

Le design fait 1280×720 ; `app/stage.tsx` le met à l'échelle de la fenêtre. Les feuilles de style du design sont reprises telles quelles
(une règle par ligne) : `styles/base.css` pour ce que tous les écrans partagent, un fichier `.css` par fonctionnalité à côté de son code,
`styles/overrides.css` pour ce que l'intégration ajoute. L'ordre d'import est dans `app/styles.ts` : il compte.

## Organisation de `apps/activity/src`

| Dossier | Contenu |
| --- | --- |
| `app/` | Démarrage : connexion Discord (`app.tsx`), choix du mode (`mode-root.tsx`), choix de l'écran du casino (`game-root.tsx`, `use-screen-flow.ts`), mise à l'échelle (`stage.tsx`), feuilles de style (`styles.ts`) |
| `features/<écran>/` | Un dossier par écran ou jeu (`home-menu`, `home` (le salon du casino), `adventure`, `lobby`, `blackjack`, `roulette`, `slots`, `snake`, `poker`, `dice`, `whats-new`, `results`, `profile`, `settings`) : l'écran (`*-screen.tsx`), ses sous-composants, ses hooks (`use-*.ts`), ses règles pures et son CSS |
| `shared/ui/` | Composants réutilisables : `Avatar`, `Chip`, `Coin`, `WalletPill`, `LevelBadge`, `GameHeader`, `BackButton`, `Toast`, `Confetti`… |
| `shared/hooks/` | Hooks réutilisables : `useErrorToast`, `useEnterGame`, `useTick`, `useTimeouts` |
| `shared/lib/` | Fonctions pures : formats (`format.ts`), couleurs et jetons (`colors.ts`), confettis (`confetti.ts`), stockage navigateur (`storage.ts`) |
| `shared/net/` | Socket du serveur de tables (`socket.ts`), client HTTP d'Aventure (`adventure.ts`), connexion Discord (`discord.ts`), textes d'erreur (`messages.ts`) |
| `shared/audio/` | Musique de fond (`music.ts`) et ses pistes (`tracks/`) |

Règles : une fonctionnalité n'importe pas une autre fonctionnalité (sauf le type `RoundResult` de `results`, lu par `app/`) ;
`shared/` n'importe jamais `features/`. Imports par l'alias `@/` (= `src/`), sans fichiers `index.ts`. Fichiers en kebab-case.
Ce qui revient dans deux écrans va dans `shared/` : on n'y copie pas un bloc d'un écran à l'autre.

| Écran | Fichier | Donnée |
| --- | --- | --- |
| Salon (vote) | `features/home/home.tsx` | `HallView` : membres du salon vocal, votes, majorité (`Hall`, `tables/hall.ts`) |
| Lobby (compte à rebours) | `features/lobby/lobby.tsx` | `HallView.launchInMs`, places = membres dans l'ordre d'arrivée |
| Table de blackjack | `features/blackjack/table-screen.tsx` | `TableView` ; la révélation du croupier est rejouée côté interface |
| Fin de manche et classement | `features/results/results.tsx` | `TableView.ranking` (gains cumulés par table, en mémoire) |
| Ma tenue | `features/profile/profile.tsx`, `shared/lib/cosmetics.ts` | niveau du bot ; choix gardé dans le navigateur |

Le salon vote à la majorité stricte des membres connectés ; une fois atteinte, le compte à rebours (`launchMs`, 6,5 s dont la bannière
« On y va ») part pour tout le monde et retombe au vote si la majorité se perd. Les réactions emoji (`react`) sont relayées à tout le salon,
au plus une toutes les 400 ms par membre. Les portefeuilles des connectés sont relus toutes les 3 s (`walletSyncMs`, via la file d'actions de la salle) : un `/work` fait ailleurs apparaît sans action du joueur. Les photos de profil sont relayées par `/api/activity/avatar/<id|bot>` (l'Activity ne joint pas le CDN Discord). Le niveau vient de `member_xp` (`progressOf`) via `TableBank.progress`.

Roulette à plusieurs (écran 8) : `tables/roulette-game.ts` (phases `bet` 20 s → `spin` → `result`, tirage `secureRandom`), règles dans
`domain/casino/roulette-table.ts` (cases `n0..n36`, `red`, `black`, `odd`, `even`, `low`, `high`, `d1..d3`, `c1..c3`). Un membre envoie son
bulletin (`roulette_ready {bets}`), la **mise totale** est débitée d'un coup (couverte par `WORST_NET.roulette`) ; le tirage part quand tous
les participants sont prêts ou à l'échéance. `roulette_unready`, `back` ou la déconnexion pendant les mises remboursent ; un abandon aussi.
Les messages WebSocket sont limités à 2 KiB. Clés d'idempotence `rlt:<manche>:<membre>:bet|out|refund`.

Machine à sous : `tables/slots-game.ts`. Chacun joue seul (`slots_spin {bet}`) mais le tirage, le paiement, les limites, la cagnotte et la
clé d'idempotence sont ceux de `/casino slots` (`CasinoService.slots`, via `casinoBank.slots`) : aucune règle propre à l'Activity. Seule la
ligne du milieu paie ; les deux autres lignes affichées sont du décor que l'interface ne laisse jamais former trois symboles identiques.
Le tableau des gains vient du serveur (`SlotsView.pays`). Le fil « Gains du salon » n'est publié qu'après `revealMs`, une fois les rouleaux
arrêtés sur l'écran du joueur, et l'interface retient le portefeuille et la cagnotte jusque-là.

Snake Battle : 2 à 8 joueurs, `tables/snake-game.ts` (le match : mises, compte à rebours, manches, classement, paiement) autour de `domain/casino/snake.ts` (une manche : grille 40×22 qui téléporte aux bords, déplacements, collisions, objets, effets, gagnant ; temps explicite, aléa injecté). Le serveur est seul juge : le client envoie `snake_dir {dir}` (0 haut, 1 droite, 2 bas, 3 gauche, tel que pressé : le serveur applique les commandes inversées et refuse les demi-tours) et `snake_use`, et reçoit une vue `snake` complète à chaque pas qui change quelque chose (tick de 33 ms, un pas de serpent = 115 ms). Mise : `snake_ready {bet}` parmi 10/25/50/100, la première fixe le montant de tous ; il faut au moins 2 joueurs présents, sinon `need_players` et rien n'est prélevé ; une fois deux joueurs prêts, les autres ont `betMs` (20 s). La cagnotte (mise × joueurs) est versée une seule fois à la fin des 3 manches (manches gagnées, puis victimes ; égalité parfaite = partage), clés `snk:<partie>:<membre>:bet|out|refund`. Qui part en pleine partie est éliminé et perd sa mise (s'il ne reste personne, la partie se règle sur l'état courant) ; `abort` rembourse une partie non terminée. L'argent passe par le même compte du casino que les autres jeux (`casino:snake:*`) mais sans pire gain à couvrir : il ne rend que ce que les joueurs ont mis. Limites fixes (10–100), pas de réglage par serveur ni de coupure par jeu dans le panneau (Snake n'est pas dans `GAMES`). L'interface : `features/snake/` (`snake-screen.tsx`, `snake.css`) (classes `sn-`), carte « Nouveau » sur la 2e page de l'accueil.

Poker (2 à 6 joueurs) : `tables/poker-game.ts` autour de `domain/casino/poker-table.ts` (moteur pur : blinds, tours d'enchères, side pots, abattage) et `domain/casino/poker.ts` (cartes et évaluation 7 cartes). Le joueur prend place avec un **cave** (`poker_buyin {amount}`) débité d'un coup, joue (`poker_fold|check|call|raise`) puis ressort avec son tapis (`poker_cashout`, ou en quittant). Les cartes des autres ne sont jamais dans la vue avant l'abattage. Une commission (rake) est prélevée sur chaque pot et la mise non suivie est rendue. Clés `pkr:<table>:<membre>:<cave>:in|out`, raisons `casino:poker:buyin|cashout`. Si la table est pleine : `table_full`. L'interface : `features/poker/` (classes `pk-`).

Dés (craps simplifié, `tables/dice-game.ts` + `domain/casino/dice-table.ts`) : phases `bet` → `roll` → `result`, deux dés tirés par `secureRandom`, mises sur les cases `t2..t12`, `under`, `seven`, `over`, `double` (limites par case, pire gain couvert par `casinoBetCeiling`). Clés `dct:<manche>:<membre>:bet|out|refund`, raisons `casino:dice-table:*`. Le lancer est rejoué côté interface avec Three.js (`features/dice/dice-scene.ts`, chargé à la demande dans un chunk à part, repli en dés CSS sans WebGL) et retombe exactement sur les valeurs du serveur ; les animations réduites sautent le lancer. Classes `dc-`. Poker et Dés ne sont pas dans `GAMES` (pas d'interrupteur par jeu dans le panneau). Les versions solo Discord sont `/casino des` (règle `dice`) et `/casino poker` (contre la banque, victoire ×1,9, égalité remboursée).

État dans le panneau (page Activity) : l'état des tables vit en mémoire, donc le bot en publie toutes les 15 s un instantané de **compteurs seulement** (salon vocal, jeu, phase, connectés, à table, spectateurs ; aucun membre, mise ou carte) dans `activity_room` (`tables/room-snapshots.ts`, `ActivityRoomStore`), vidé à l'arrêt. `panel_activity_rooms` ignore toute ligne non rafraîchie depuis 90 s (bot arrêté ou planté).

« Quoi de neuf ? » : `HallView.news` (4 dernières versions du journal `domain/changelog`, remplies par `TableRoom.hallFor`) alimente la fenêtre `features/whats-new/` (classes `wn-`), ouverte automatiquement à la première visite d'une nouvelle version (`sakutina.seen-version` dans le navigateur) et par le bouton « Nouveautés » du salon.

Jouer seul et regarder : `solo {game}` ouvre un jeu sans vote (seulement quand le salon vote encore) ; les autres rejoignent par la bannière « Une partie est en cours ». `watch {memberId?}` met le membre en **spectateur** (`TableRoom.spectators`) : il reçoit les vues du joueur suivi (`viewerOf`, pour la machine à sous : n'importe quel joueur à la machine), toute intention de jeu est refusée (`spectating`), `enter` le fait jouer, `back` le fait sortir. Quand le dernier joueur part, la partie se ferme et les spectateurs retournent au vote (`endIfDeserted`). Un joueur qui ne peut pas couvrir la mise minimale n'est pas attendu : la manche part dès que les autres ont misé (blackjack `readyToDeal`, roulette `waitingFor`). Les réglages du joueur (volumes général, musique et effets avec leur muet ; secousses, confettis, animations réduites ; langue) sont dans `apps/activity/src/features/settings/settings.ts` (valeurs, `effectiveVolume`) et `settings-screen.tsx` (design « 10 · Réglages », styles `settings.css` préfixés `st-`), gardés dans le navigateur. Les trois interrupteurs d'affichage agissent par classes sur la racine (`no-shake`, `no-confetti`, `reduce-motion`) ; la musique de fond (`music.ts`) suit le volume général × Musique ; les effets sonores ne sont pas encore branchés.

Pas encore branché côté serveur : les autres jeux de la page d'accueil (« Bientôt »), les cosmétiques portés par les
autres joueurs (les choix restent locaux au navigateur : personne d'autre ne les voit), les effets sonores, et le
gain d'XP en jouant (le niveau affiché est celui de `/me xp`).

Développement sans Discord : `bun run --cwd apps/activity dev` puis ouvrir `/?devToken=<jeton>&devUser=<id>&devName=<nom>` (option
absente de la version de production). Le jeton se fabrique avec `issueToken` (`tables/session-token.ts`) et le secret du serveur local.

## Boutique de cosmétiques

`domain/casino/cosmetics.ts` fixe pour chaque article son prix (pièces), son niveau ou sa réserve aux développeurs ; l'interface (`shared/lib/cosmetics.ts`) ne garde que l'aspect et **doit rester alignée** sur ces règles. `CosmeticService` débite le prix vers la réserve du serveur (`EconomyService.spendToReserve`, clé `cos:<serveur>:<membre>:<article>`) puis écrit l'achat dans `activity_cosmetic` (`slot:id`, par serveur et membre, effacé par `/me forget`). Le serveur pousse `cosmetics {owned}` à l'arrivée et après chaque `buy_cosmetic {slot,id}` ; les articles à niveau se calculent côté client, ceux des développeurs (`dev-*`) sont possédés d'office par eux et invisibles aux autres. Le choix porté reste dans le navigateur.

## Ouverture hors d'un serveur

Lancée depuis un message privé ou un appel de groupe, l'Activity n'a pas de `guildId` : `connect` demande aussi le scope `guilds`, envoie le code à `POST /api/activity/guilds` (le serveur garde le jeton Discord en mémoire 10 min, derrière un ticket) et reçoit les serveurs de l'utilisateur **où le bot est présent**. `app/guild-picker.tsx` les propose ; le choix part à `POST /api/activity/token` avec `{ticket, guildId, channelId}` (adhésion revérifiée avec le jeton du joueur). Le salon est ensuite celui du couple (serveur, salon du message privé).

## Déroulement d'une manche

1. Le joueur ouvre l'Activity dans un salon vocal. Le SDK Discord lui donne un code ; l'interface l'envoie à
   `POST /api/activity/token`. Le serveur l'échange contre le jeton OAuth du joueur (avec le Client Secret), vérifie que le
   joueur est **membre** du serveur annoncé et que le bot y est, puis renvoie un jeton signé (HMAC, 6 h, sans secret).
2. L'interface ouvre `wss://…/ws?token=…`. Une table existe par salon vocal (`TableRegistry`), créée à la première
   connexion et supprimée quand elle est vide.
3. S'asseoir, miser, tirer, rester, doubler : le serveur applique chaque action l'une après l'autre (file par table) et
   renvoie à chacun sa vue (`tableViewFor`). Les mises passent par `CasinoService` (`stakeSeat`, `doubleSeat`,
   `paySeat`, `refundSeat`), donc par les mêmes limites et le même grand livre que `/casino blackjack`.
4. La donne part quand tous ont misé, ou 20 s après la première mise (sans ceux qui n'ont pas misé). Un joueur sans
   action pendant 30 s « reste » ; un joueur déconnecté aussi, aussitôt. Les résultats restent 8 s, puis la manche suivante.
5. À l'arrêt du bot, les mises d'une manche inachevée sont rendues (`TableRegistry.abortAll`).

Chaque écriture d'argent a une clé d'idempotence (`bjt:<manche>:<joueur>:<bet|double|out|refund>`).

## Déploiement

- Domaine : `activity.sakutina.isweat.xyz` (CNAME vers `sakutina.isweat.xyz`, service Render du bot). Le bot reconnaît l'Activity à ses
  **chemins** (`/ws`, `/api/activity/*`, `/assets/*`) et à `frame_id` (que Discord ajoute toujours à l'URL d'ouverture), jamais à
  l'en-tête `Host` (les proxys de Render et de Discord peuvent le réécrire). Sans `frame_id`, la racine reste la page de
  statut du bot, et `/api/v1/*` (santé) aussi : les deux domaines partagent le même service. Ouvert dans un navigateur,
  l'interface affiche « frame_id query param is not defined » : c'est le SDK Discord, qui exige d'être dans Discord.
- Portail Discord : Activités activées, mapping racine `/` → `activity.sakutina.isweat.xyz`, plateforme Web.
- `DISCORD_CLIENT_SECRET` (Render) active l'Activity ; sans lui, rien ne change pour le reste du bot. Le Client ID est
  `DISCORD_APPLICATION_ID` côté serveur et `VITE_DISCORD_CLIENT_ID` (public, `apps/activity/.env.production`) côté interface.
- Le `Dockerfile` construit `apps/activity` dans une étape à part et copie `dist/` dans l'image du bot.
- Développement : `bun run --cwd apps/activity dev` (le serveur du bot sur le port 3000 reçoit `/api` et `/ws` par proxy).
  L'Activity ne s'ouvre qu'à l'intérieur de Discord (le SDK en a besoin) : tester dans un salon vocal, avec un tunnel
  HTTPS en Cible du mapping.

## Limites connues

- Pas de limitation de débit sur `/api/activity/token` ni sur les messages WebSocket (au plus 2 Kio par message) ; le mode Aventure, lui, en a une (voir plus haut).
- Une seule table de blackjack par salon vocal, 4 places ; pas de division, d'assurance ni de reddition.
- L'état des tables est en mémoire : un redémarrage du bot interrompt les manches (mises rendues à l'arrêt propre).

## Musique de fond

Quatre pistes dans `apps/activity/src/shared/audio/tracks/` (servies sous `/assets/`, donc par le bot), lues en boucle aléatoire par `shared/audio/music.ts` après le premier clic (les navigateurs et l'iframe de Discord refusent le son avant). Elles sont **égalisées à -18 LUFS** (EBU R128, crête -1,5 dBTP, MP3 128 kb/s) par `tools/normalize-music.sh <nom>=<fichier source> …` : pour en ajouter une, relancer ce script avec la source, puis la lister dans `TRACKS`. Le volume joué est (général × musique)² multiplié par une enveloppe qui monte et descend sur 2,5 s au début et à la fin de chaque piste (`fadeEnvelope`, mise à jour toutes les 50 ms), et 0 met en pause. Vérifier que la licence des pistes autorise cet usage.

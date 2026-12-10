# Activity Discord : casino à plusieurs

Une Activity est une web app que Discord ouvre dans une iframe, au-dessus d'un salon vocal. Ici : des tables de casino
partagées (blackjack d'abord), avec les pièces du bot.

## Séparation (à respecter)

| Zone | Rôle | Peut importer |
| --- | --- | --- |
| `apps/activity/` | Interface seule (Vite + React + SDK Discord), servie en fichiers statiques | `@sakutina/activity-protocol` uniquement. **Jamais** `apps/bot`. |
| `packages/activity-protocol/` | Types des messages entre l'interface et le serveur. Aucun code exécutable, aucune dépendance | rien |
| `apps/bot/src/tables/` | Serveur de tables : état en mémoire, vue par joueur, WebSocket | `domain/`, `shared/`, le protocole. Ni `discord.js`, ni base, ni `http/`, ni `app/` (`architecture.test.ts`). |
| `apps/bot/src/domain/casino/` | Règles du jeu, **partagées avec le solo** (`blackjack.ts`) ; `blackjack-table.ts` est le moteur multi-mains pur | rien d'extérieur |

`app/` assemble le tout au démarrage ; `http/` ne fait que passer les requêtes. L'argent passe uniquement par
`EconomyService` (grand livre, atomique), jamais par l'interface. Le nom `tables/` évite la confusion avec
`domain/activity/` (les compteurs d'activité des membres).

## Règles de confiance

- Le client envoie des **intentions** (`ClientMessage` : s'asseoir, miser, tirer, rester, doubler). Le serveur décide.
- Le serveur ne donne jamais le jeu restant ni la carte cachée du croupier (`tables/table-view.ts`, testé).
- Les jeux ont les mêmes tirages et limites que le bot (`assertPlayable`, `WORST_NET`) : aucun avantage côté web.
- Le Client Secret Discord n'existe que dans l'environnement du serveur (Render), jamais dans le navigateur.

## Déploiement

- Domaine : `activity.isweat.pro` (CNAME vers `sakutina.isweat.pro`, service Render du bot), mappé en racine `/` dans le
  portail Discord (Activités → Mappings d'URL).
- Client ID : `1566435489974845590` (public). Variable du front : `VITE_DISCORD_CLIENT_ID`.
- Reste à faire côté serveur : variable `DISCORD_CLIENT_SECRET`, service des fichiers de `apps/activity/dist`, WebSocket
  `/ws`, échange du code OAuth (`/api/activity/token`), construction du front dans le `Dockerfile`.

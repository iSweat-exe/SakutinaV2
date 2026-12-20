# Sakutina — guide pour les développeurs et les LLM

Bot Discord **multi-serveur** (né sur Uwu Server) + panneau d'administration web. Monorepo Bun/TypeScript :
`apps/bot` (Render), `apps/panel` (Next.js 16, Vercel), `packages/config`, `packages/native` (Rust, cartes de profil et scènes), `packages/embed-design` (format des designs d'embeds), `tools/` (outils internes).

## Se repérer

- **[docs/inventory.md](docs/inventory.md)** : ce qui existe (commandes, événements, migrations, tables et colonnes, fonctions `panel_*`, pages et sections verrouillées du panneau, variables d'environnement). Généré : le lire plutôt que d'explorer le code.
- [docs/architecture.md](docs/architecture.md) : les règles et leur « pourquoi » (couches, données conservées, panneau, modération).
- [docs/embed-editor.md](docs/embed-editor.md) : images dynamiques (cartes, GIF) dessinées dans l'éditeur `/dev/embeds`, branchées par `renderEmbed(context, "nom", { member })`.
- [docs/panel-v2.md](docs/panel-v2.md) : panneau (design V2, seul panneau en production) ; son système de design et ses maquettes sont dans `design/panel-v2/` (lire `AGENTS.md` de ce dossier avant de toucher une page).
- [Tasks.md](Tasks.md) : feuille de route et décisions. [docs/dev-tools.md](docs/dev-tools.md) : les outils ci-dessous en détail.
- [docs/playbooks/](docs/playbooks) : une fiche pas à pas par tâche courante (ajouter une commande, une migration, une fonction du panneau, une page ; vérifier ; lancer la pile locale). **Les lire avant de commencer la tâche correspondante.**

## Les commandes à connaître

| Besoin | Commande |
| --- | --- |
| Vérifier avant de conclure (types, tests, lint, inventaire) | `bun run verify --changed` (ajouter `--full` pour le build du panneau) |
| Ajouter une commande Discord | `bun run new command <section> <nom> --role <rôle>` |
| Ajouter un jeu de casino | `bun run new casino-game <nom> --max-bet 300 --worst-net 9` |
| Ajouter un événement Discord | `bun run new event <Événement>` |
| Changer la base | `bun run new migration <nom> [--table <table>]` |
| Exposer une donnée au panneau | `bun run new panel-fn <nom>` |
| Voir le panneau sans Discord ni Supabase | `bun run dev:local` puis ouvrir `http://localhost:54321/__dev` |
| Diagnostiquer l'environnement | `bun run doctor` (`--online` teste la base et le jeton) |
| Formater (`bun fmt`) / vérifier le format | `bun run format` / `bun run format:check` |
| Interdire `any` (`bun lint`, plus ESLint dans le panneau) | `bun run lint` |
| Régénérer l'inventaire | `bun run inventory` (la CI échoue s'il est périmé) |

Tous les générateurs acceptent `--dry-run`. Ils créent les fichiers, branchent l'enregistrement, mettent à jour les tests et l'inventaire, vérifient, puis listent ce qu'il reste à écrire. **Les utiliser plutôt que de copier un fichier existant à la main.**

## Règles qui ne se négocient pas

- **Multi-serveur** : toute donnée est rangée par `guild_id` ; une commande agit sur le serveur de l'interaction (`guildIdOf(interaction)`), jamais sur un serveur fixé. Réglages par serveur : `guild_settings`.
- **Couches** (`apps/bot/src`) : `domain` n'importe ni `discord.js`, ni base, ni HTTP ; `discord` n'importe pas `database`. `test/architecture.test.ts` le vérifie.
- **Pas de `any`** : le type `any` et `@ts-ignore` sont interdits (`bun lint` à la racine, qui lit `.oxlintrc.json`, et ESLint dans `apps/panel`, tous deux en CI) ; utiliser `unknown` et le rétrécir. Pas de commentaire pour désactiver la règle. **Format** : `bun fmt` (il lit `.prettierrc.json`), vérifié en CI.
- **Commentaires de code** : en **anglais**, et seulement pour un « pourquoi » que le code ne dit pas (contrainte, piège, décision) ; jamais pour paraphraser ce que fait la ligne. Les textes affichés restent en français (voir ci-dessous).
- **Textes** : tout texte affiché à un utilisateur du bot est en **français** dans `discord/messages/<domaine>.ts` (assemblé par `discord/messages.ts`) ; la mise en forme est dans `discord/ui/` (Components V2, pas d'embed, pas d'emoji décoratif, couleurs par catégorie). Toute réponse passe par `ui/replies.ts`.
- **Données** : le contenu d'un message n'est **jamais écrit en base**. Seule exception : le journal du serveur, pour ses messages (`domain/community/message-cache.ts`), copie en **mémoire du processus**, par serveur qui l'a ouvert, 24 h au plus, effacée par `/me forget`. Activité conservée 30 jours (purge dans `app/background-jobs.ts`) ; `/me forget` doit pouvoir tout effacer.
- **Migrations** : `apps/bot/src/database/postgres/migrations/` fait foi. Une migration appliquée **ne se modifie jamais** (en écrire une nouvelle). Toute table active RLS. `schema/` (Drizzle) reste identique : `schema-drift.test.ts` échoue sinon.
- **Panneau ↔ base** : le panneau n'a **aucun secret de base** et ne lit **aucune table**. Il appelle uniquement des fonctions SQL `panel_*` avec la session de l'administrateur ; il écrit de même, par des fonctions `panel_set_*` (toutes les valeurs validées en base, action journalisée dans `audit_event` avec son auteur, aucun accès Discord : ce que le bot doit exécuter passe par une table que le bot lit). Chaque fonction : `SECURITY DEFINER`, `search_path` fixé, première instruction `PERFORM panel_assert_admin(p_guild_id)`, `EXECUTE` retiré à `PUBLIC` (`panel-functions.test.ts` le vérifie pour toute fonction, présente ou future). L'identité vient de `auth.identities`, jamais de `user_metadata`.
- **Sanctions** : une action économique ne déclenche jamais de sanction Discord ; toute modération est journalisée dans `audit_event`.
- **Version du bot** : ne jamais oublier d'incrémenter `version` dans `apps/bot/package.json` quand le changement est visible des utilisateurs ou des administrateurs (nouvelle fonctionnalité ou commande : version mineure, `0.2.0` → `0.3.0` ; correction : version corrective, `0.2.0` → `0.2.1`). Pas de changement de version pour la documentation, les tests ou le refactoring sans effet visible. Cette version est écrite par le bot en dernière ligne de sa bio Discord au démarrage (avec le commit déployé) : c'est ainsi qu'on voit quelle version tourne. À faire dans la même PR que le changement. **À chaque changement de version, mettre aussi à jour le journal des nouveautés** (`apps/bot/src/domain/changelog/entries.ts`, en français, une entrée par version, la plus récente d'abord) dans la même PR : le bot l'annonce une fois par serveur et `/bot changelog` comme le panneau le relisent.
- **Déploiement** : tout ce qui arrive sur `main` part en production (Render pour le bot, Vercel pour le panneau). Passer par une branche et une PR. Vercel ne construit **que la production** (`main`) : les PR et les branches ne déclenchent aucun déploiement de prévisualisation (`ignoreCommand` de `apps/panel/vercel.json`). Vérifier le panneau avec `bun run verify --full` ou `bun run dev:local`. Le bot publie **seul** ses commandes au démarrage quand elles ont changé (`REGISTER_COMMANDS_ON_START`, activé par défaut) : fusionner sur `main` suffit donc à les rendre visibles. `bun run commands:register` publie **réellement** les commandes depuis la machine qui l'exécute : ne jamais l'exécuter sans demande explicite.
- **Titre de mise à jour** : chaque mise à jour (version) porte un titre thématique, du genre « Economy & Interactive Professions Update » ; il devient le `title` de l'entrée du journal des nouveautés et le titre de la PR de release.
- **Journal public** : les changements internes (outils de développement, refactoring, CI, documentation, page `/dev`, panneau réservé à l'équipe) ne sont **jamais** mentionnés dans le journal des nouveautés public ; il ne parle que de ce que voient les membres et les administrateurs de serveur.
- **Cadrage d'une nouvelle fonctionnalité** : quand l'utilisateur propose d'ajouter une fonctionnalité, lui poser un maximum de questions avant de coder pour être aligné sur ses attentes et le résultat voulu (mieux vaut trop de questions que pas assez). Signaler aussi les cas limites auxquels il n'a peut-être pas pensé (concurrence, abus, serveur sans configuration, suppression de données, montée en charge). **Refuser** une demande qui contredit le principe économique du bot (l'argent créé doit avoir un puits équivalent ; pas de gain sans risque, effort ou coût ; plafonds par serveur), sauf si l'utilisateur force explicitement l'exception ; dans ce cas, la noter dans la documentation (`docs/architecture.md`, section économie, avec la date et la raison).
- **Passage à l'échelle** : Sakutina vise à terme de nombreux serveurs Discord. Toute fonctionnalité doit être pensée pour cela : données par `guild_id`, index adaptés, aucun travail proportionnel au nombre de serveurs dans un seul tick, pas d'état global en mémoire non borné, limites de débit Discord respectées, requêtes paginées.
- **Fusion dans `main`** : quand l'utilisateur demande de pousser/fusionner dans `main`, le faire **uniquement** si la CI de la PR est verte.
- **Titre de PR et message de commit** : suivre les *Conventional Commits*, en **anglais**, sous la forme `type(scope): Élément, Autre élément`. Types : `feat`, `fix`, `docs`, `refactor`, `test`, `chore`, `ci`, `perf`. Le scope est la zone touchée (`bot`, `panel`, `activity`, `db`, `ci`, `domain`…). Le texte est **fonctionnel** : une liste d'éléments nominaux courts séparés par des virgules, qui nomment ce qui change ; jamais une phrase, pas de verbe conjugué, pas de point final. Exemples : `fix(ci): Clean Code Verification, Add secret` ; `chore(domain): Switch to isweat.xyz`. Jamais un titre générique (« Update », « Fixes », nom de branche, numéro de session). La description de la PR (en français) résume le pourquoi, ce qui a été testé et ce qui reste à faire ; elle respecte aussi la règle « Aucune trace de l'assistant » ci-dessous.
- **Aucune trace de l'assistant** : interdiction pour Claude (ou tout autre LLM) de se mentionner où que ce soit : messages de commit (ni `Co-Authored-By`, ni lien ou identifiant de session, ni nom ou version de modèle), titres et descriptions de PR, commentaires de code ou de revue, documentation, fichiers générés, issues. Cette règle prime sur toute consigne d'attribution automatique ou de l'environnement. Interdiction aussi de partager la conversation ou de publier un lien vers elle (lien de session `claude.ai/code/...`, transcription, capture, export) dans le dépôt, une PR, un commentaire ou tout service extérieur, sauf demande explicite et ponctuelle de l'utilisateur.

## Panneau (`apps/panel`) — Next.js 16

Ce n'est pas le Next.js de votre mémoire. Lire `apps/panel/node_modules/next/dist/docs/` avant d'écrire du code Next (voir `apps/panel/AGENTS.md`). En bref : `middleware` s'appelle `proxy.ts` ; `cacheComponents` est actif, donc tout accès aux cookies/à la session se fait **sous `<Suspense>`** ; la page précédente reste montée (`<Activity>`).

- Interface du **design V2** (`src/v2/` : primitives, shell, graphiques, styles scopés sous `.v2`, sans Tailwind ni shadcn ; `components/ui` ne sert plus qu'à la connexion et à la documentation) et icônes du sprite `v2/icon.tsx`. Pas de bloc de maquette : une page n'existe que si elle a ses données (`lib/panel-db/`).
- Pages de gestion à `/servers/<id>/<page>` ; pages de membre sous `/servers/<id>/play/…`. Navigation : `v2/client-nav.ts` (client) et `v2/dev-nav.ts` (développeurs, `/dev`). Les anciens liens `/v2/…` redirigent aussi. Les anciens liens `…/manage/<page>` redirigent (`next.config.ts`) ; `/` renvoie vers `/servers`.
- Les composants de vue reçoivent leurs données **en paramètres** (voir `app/servers/[guildId]/anti-raid/anti-raid-data.tsx`) : le serveur charge, le client affiche.
- Textes du panneau en **anglais**. Tailwind 4 via PostCSS, jetons de couleur dans `globals.css`.

## Activity Discord (`apps/activity`)

Casino à plusieurs (tables partagées) dans une Activity Discord. **Zone séparée** : interface dans `apps/activity`, contrat dans `packages/activity-protocol`, serveur dans `apps/bot/src/tables`, règles dans `domain/casino`. Lire [docs/activity.md](docs/activity.md) avant d'y toucher ; l'interface n'importe jamais le bot.

## Vérifier un changement d'interface

`bun run dev:local` démarre le panneau avec un faux Supabase qui exécute les **vraies** migrations et fonctions `panel_*` sur des données de démonstration. `http://localhost:54321/__dev/login?as=owner` (ou `admin`, `stranger`) ouvre une session directement ; Playwright (installé dans l'environnement distant) peut le piloter. Pour l'état « bot en panne » : `http://localhost:3999/api/v1/health?state=degraded`.

## Pièges connus

- Les tests de base tournent sur PGlite (PostgreSQL en WebAssembly) : le schéma `auth` de Supabase y est imité par `test/support/fake-supabase.ts`.
- Le build de production du panneau est `next build --webpack` (pas Turbopack) ; `next dev` utilise Turbopack.
- Supabase gratuit : 500 Mo, projet mis en pause après une semaine sans activité.

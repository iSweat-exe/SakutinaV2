# Panneau V2 — design et plan de migration

Le panneau V2 remplacera le panneau actuel (`apps/panel`). Cette étape ne fait qu'**apporter le design système et les maquettes** ; aucune migration de code n'est commencée.

## Contenu de `design/panel-v2/`

| Élément | Rôle |
| --- | --- |
| `AGENTS.md` | Système de design complet (direction artistique, jetons, composants, interactions, **« MIGRATION BRIEF »**). À lire en entier avant de toucher une page V2. Source de vérité : si un écran le contredit, corriger l'écran ou ce fichier. |
| `tokens.css` | Jetons de couleur, ombres, easing (clair, sombre, accent Dev via `.app.dev`). Source unique des valeurs. |
| `templates/*.dc.html` | Chaque page en maquette (bureau + `*Mobile`). Des maquettes à traduire en React, pas du code à livrer. |
| `canvas.json` | Disposition du tableau de maquettes. |
| `generators/` | Scripts Python/CSS/JS qui génèrent les pages Dev : modifier les générateurs, pas les pages générées. |

Le dossier est exclu de Prettier (`.prettierignore`) : ce sont des exports repris tels quels. Seul changement : une accolade en trop dans `tokens.css` (`.app.dev{{` → `.app.dev{`).

## Principes à retenir

Clair d'abord, un seul accent par panneau (vert client `#2B5846`, indigo Dev `#3B4694`), jamais de couleur, rayon, ombre ou easing en dur (variables CSS), enregistrement automatique avec toast et Annuler, composants personnalisés uniquement (pas de `<select>` natif), desktop et mobile livrés ensemble, textes d'interface en anglais.

## Socle (fait)

Le socle vit dans `apps/panel/src/v2/` et **cohabite** avec l'ancien panneau : rien de l'existant n'est modifié.

- `styles/tokens.css`, `base.css`, `primitives.css` : jetons et classes du design, **tous scopés sous `.v2`** (l'ancien panneau définit déjà `--accent`, `.grid`, `.row`… globalement). Le thème suit la classe `dark` de `<html>` (même clé `sakutina-theme`) : aucune bascule à écrire.
- Polices Schibsted Grotesk et Martian Mono auto-hébergées (`fonts/`, licence OFL).
- `V2Root` (jetons, polices, sprite d'icônes, toasts), `Shell` (grille 272 px, sidebar à groupes animés, tiroir mobile, palette `Ctrl K`), `useToast` (pile, priorité, Annuler, clé de remplacement), `useAutoSave` + `SaveStatus`, primitives (Button, Switch, Segmented, Dropdown, Tile, Banner, Status, Skeleton, EmptyState, KpiStrip, PageHeader, Section).
- Données et surcouches : `BarChart` et `AreaChart` (axes arrondis, jours sans donnée masqués, limite en pointillés, étiquettes éclaircies sur mobile), `DataTable` (lignes à filets, empilée sous 760 px, squelettes, état vide), `ExpandableRow`, `DatePicker` (clavier complet, calcul en UTC), `Input`, `Field`, `Stepper`, `Tooltip`, `Modal` et `ConfirmDialog` (focus piégé, feuille basse sur mobile). Calculs purs testés : `calendar.ts`, `chart-math.ts`.
- Référence vivante : `/design-system` (réservée aux développeurs), pour contrôler chaque composant en clair et en sombre.

Écarts assumés par rapport au brief : CSS global scopé plutôt que CSS Modules (les noms de classes du design sont conservés), et l'accent Dev en sombre est un indigo éclairci choisi à l'œil, à valider. Le brief déconseille Tailwind et shadcn pour V2 : les composants V2 n'en utilisent pas ; l'ancien panneau garde les siens jusqu'à son remplacement.

## Pages migrées

Les pages reconstruites vivent sous `/v2/servers/<id>/…` (même base, mêmes fonctions `panel_*`, aucune nouvelle migration) à côté de l'ancien panneau, qui reste la valeur par défaut jusqu'à ce que tout soit migré. Le menu V2 (`v2/client-nav.ts`, liste `MIGRATED`) renvoie vers l'ancien panneau pour les pages pas encore migrées (toutes les pages du client le sont désormais).

- **Tableau de bord** (`/v2/servers/<id>/dashboard`) : indicateurs clés avec variation, activité (messages ou voix, 24 h, 7 ou 30 jours), modération récente, interrupteurs de modules avec Annuler, état du bot, bandeau en cas de raid. Les « comptes signalés » (Phaethon) de l'ancien tableau de bord ne sont pas repris : absents de la maquette.
- **Côté membre** (`play/achievements`, `play/quests`, `play/jobs`, `play/changelog`) : pas de maquette, construites avec les mêmes composants que les pages d'administration ; seule la base vérifie l'appartenance au serveur. Pages en lecture seule.
- **Lecture seule** : Presence (jours, activités), Activity (salles ouvertes, rafraîchie toutes les 10 s), Market (graphique en chandeliers `v2/candle-chart.tsx`, actions Casino ou Nasdaq 100, actionnaires).
- **Réglages en enregistrement automatique** (état dans l'en-tête, aucun bouton Enregistrer) : Jobs (+ tableau des 20 niveaux), Achievements, Auto-Mod, Onboarding (éditeur et aperçu Discord), Changelog (annonce + versions). Si une valeur est incomplète (salon manquant, message vide), la dernière version complète reste celle qui est envoyée.
- **Actions avec confirmation ou Annuler** : Modules (interrupteurs avec Annuler), Invites (réinitialisation confirmée dans une fenêtre).
- **Automation** (`/v2/servers/<id>/automation`, éditeur plein écran à `…/automation/<id ou new>`) : liste (indicateurs, chaînes d'étapes, modèles) et éditeur de flux (React Flow pour la logique, présentation V2 dans `v2/automation/`). Les actions serveur de l'ancien panneau sont réutilisées. Le bouton « Test workflow » de la maquette n'existe pas : aucun moteur de test côté bot.
- **Embeds** (zone développeur, `/v2/dev/embeds` et éditeur plein écran `/v2/dev/embeds/<nom>`) : coque `app/v2/dev/` (accent indigo, `v2/dev-nav.ts`). Même logique que l'ancien éditeur (`lib/embeds/`), présentation dans `v2/embeds/`. Pas de menu contextuel (raccourcis clavier et barre d'alignement à la place) ni d'onglet « Lien » (le format ne connaît que fichiers et données).
- **Communauté et progression** (Profiling, Social, Community tools, Random events, Tickets, Roles, Messages, XP & levels, Quests, Member history) : mêmes données et actions serveur que l'ancien panneau, styles propres à chaque page dans `v2/styles/pages.css` (portée `.pg-<page>`). Réglages en enregistrement automatique ; Roles et Messages enregistrent un élément existant au fil des changements et demandent un bouton « Create » pour un nouvel élément. Écarts avec les maquettes, faute de données ou d'action côté panneau : pas de « Close/Reopen » ni de « Send panel » (Tickets, le bot gère), pas de courbe de niveaux ni de récompenses par rôle (XP & levels), pas de « Clear history » (Member history, la lecture d'un historique est journalisée), pas de rotation des quêtes (Quests : réglage du fuseau et du plafond hebdomadaire seulement), « On arrival » reste dans Onboarding (Roles).
- **Sécurité et économie** (Anti-Raid, Moderation, Phaethon, Balance, Casino, Shop) : mêmes données et actions serveur que l'ancien panneau. Réglages en enregistrement automatique (règles Anti-Raid, auto-modération, règles de l'économie, réglages de la boutique) ; les actions ponctuelles (verrouillage, levée d'une sanction, bannissement, versement depuis la réserve, don d'objet, archivage) passent par une confirmation et un toast. Le curseur est partagé (`v2/range.tsx`). Écarts avec les maquettes : pas de plage de mise modifiable au Casino (les plafonds sont fixés par le bot ; la plage est affichée en lecture seule), dossier Phaethon et éditeur d'objet de la boutique dans une fenêtre (pas de maquette dédiée), l'édition d'un objet reste un formulaire complet avec bouton « Save item ».
- **Zone développeur** (Overview, Errors, Background jobs, Availability, Shards, Commands, Servers, Growth, Bug reports, To-Do, Database, Permissions, Embeds) : toutes sous `/v2/dev/…`, mêmes chargeurs `lib/panel-db/developer` et mêmes actions serveur que l'ancien `/dev`. `v2/dev-page.tsx` (`DevPage` : chargement, bandeau d'erreur, heure de lecture dans l'en-tête) joue le rôle de `GuildPage`. Les actions (résoudre un rapport, déplacer une tâche, changer les permissions) se font avec un toast et Annuler. Écarts avec les maquettes : To-Do choisit une date d'échéance sans heure (fin de journée UTC, l'heure déjà enregistrée est conservée si le jour ne change pas), Commands marque les jours où 10 % des exécutions ou plus ont échoué (le graphique n'a qu'une série), Permissions enregistre à chaque changement (pas de bouton).
- **Hors serveur** : « Vos serveurs » (`/v2/servers`, sans barre latérale) et la page 404 (`app/not-found.tsx`).
- Aides communes : `v2/guild-page.tsx` (`GuildPage` : accès, chargement, bandeau d'erreur ; `header={false}` pour les pages dont la vue cliente dessine son en-tête avec l'état d'enregistrement), `Meter`, `Tag`, `RoleChips`, `ChannelDropdown`, `Textarea`, `Releases`, `AchievementRows`, `JobLevels`, `AutoRefresh`. `GuildPage` n'est **pas** dans le barrel `@/v2` (il importe du code serveur) : l'importer depuis `@/v2/guild-page`.

## Étapes suivantes

1. Lire le « MIGRATION BRIEF » de `AGENTS.md`.
2. Traduire les pages dans l'ordre du brief (tableau de bord, modération…), en gardant les fonctions `panel_*` existantes.
3. Retirer l'ancien panneau une fois la parité atteinte.

Les règles de `CLAUDE.md` (panneau sans secret de base, fonctions `panel_*`, Next.js 16, etc.) restent valables pour la V2.

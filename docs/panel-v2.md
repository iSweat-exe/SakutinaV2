# Panneau V2 — design et plan de migration

Le panneau V2 est **le panneau de production** (`apps/panel`) : l'ancien panneau (shadcn/Tailwind) a été supprimé et les pages V2 vivent désormais aux adresses d'origine (`/servers/<id>/…`, `/dev/…`). Les anciennes adresses `/v2/…` redirigent (`next.config.ts`).

## Contenu de `design/panel-v2/`

| Élément | Rôle |
| --- | --- |
| `AGENTS.md` | Système de design complet (direction artistique, jetons, composants, interactions, **« MIGRATION BRIEF »**). À lire en entier avant de toucher une page V2. Source de vérité : si un écran le contredit, corriger l'écran ou ce fichier. |
| `tokens.css` | Jetons de couleur, ombres, easing (clair, sombre, accent Dev via `.app.dev`). Source unique des valeurs. |
| `templates/*.dc.html` | Chaque page en maquette (bureau + `*Mobile`). Des maquettes à traduire en React, pas du code à livrer. |
| `canvas.json` | Disposition du tableau de maquettes. |
| `templates/_runtime/`, `templates/assets/` | Ce que les maquettes chargent : les servir en HTTP pour les regarder (voir `README.md`). |

Le dossier est exclu de Prettier (`.prettierignore`) : ce sont des exports repris tels quels.

## Principes à retenir

Clair d'abord, un seul accent par panneau (côté client la teinte choisie, vert `#2B5846` par défaut ; indigo Dev `#3B4694`), jamais de couleur, rayon, ombre ou easing en dur (variables CSS), enregistrement automatique avec toast et Annuler, composants personnalisés uniquement (pas de `<select>` natif), desktop et mobile livrés ensemble, textes d'interface en anglais.

## Socle (fait)

Le socle vit dans `apps/panel/src/v2/`.

- `styles/tokens.css`, `base.css`, `primitives.css`, puis `polish.css` (comportements communs des maquettes, chargé après les styles des pages) et `settings.css` : **tous scopés sous `.v2`**.
- Apparence (fenêtre Settings de la barre latérale, `settings.tsx`) : thème clair, sombre ou système (clé `sakutina-theme`, sombre tant que rien n'est choisi), teinte, taille du texte et réduction des animations (clé `sakutina-prefs`), gardés dans le navigateur. Le script de `prefs-script.ts`, dans le layout racine, les applique avant le premier rendu (classe `dark` et attributs `data-tint`, `data-size`, `data-motion` sur `<html>`, recopiés par `V2Root`) ; `prefs.ts` les lit et les écrit. L'onglet Language des maquettes n'est pas repris (le panneau n'est qu'en anglais).
- Polices Schibsted Grotesk et Martian Mono auto-hébergées (`fonts/`, licence OFL).
- `V2Root` (jetons, polices, sprite d'icônes, toasts), `Shell` (grille 272 px, sidebar à groupes animés, tiroir mobile, palette `Ctrl K`), `useToast` (pile en bas à droite, priorité, Annuler, clé de remplacement), maintien pour confirmer (`hold.ts` : `<Button hold="Hold to delete">`), `useAutoSave` + `SaveStatus`, primitives (Button, Switch, Segmented, Dropdown, Tile, Banner, Status, Skeleton, EmptyState, KpiStrip, PageHeader, Section). `PageHeader` reprend l'icône de l'entrée de barre latérale de la page ; une page sans entrée la passe avec `icon`.
- Données et surcouches : `BarChart` et `AreaChart` (axes arrondis, jours sans donnée masqués, limite en pointillés, étiquettes éclaircies sur mobile), `DataTable` (lignes à filets, empilée sous 760 px, squelettes, état vide), `ExpandableRow`, `DatePicker` (clavier complet, calcul en UTC), `Input`, `Field`, `Stepper`, `Tooltip`, `Modal` et `ConfirmDialog` (focus piégé, feuille basse sur mobile). Calculs purs testés : `calendar.ts`, `chart-math.ts`.
- Référence vivante : `/design-system` (réservée aux développeurs), pour contrôler chaque composant en clair et en sombre.

Écarts assumés par rapport au brief : CSS global scopé plutôt que CSS Modules (les noms de classes du design sont conservés),. Le brief déconseille Tailwind et shadcn pour V2 : les composants V2 n'en utilisent pas ; l'ancien panneau garde les siens jusqu'à son remplacement.

## Pages migrées

Toutes les pages vivent sous `/servers/<id>/…` (même base, mêmes fonctions `panel_*`, aucune migration). Les actions serveur (`actions.ts`) de l'ancien panneau ont été conservées à côté de chaque page.

- **Tableau de bord** (`/servers/<id>/dashboard`) : indicateurs clés avec variation, activité (messages ou voix ; la période 24 h, 7 ou 30 jours est choisie dans l'en-tête), modération récente, interrupteurs de modules avec Annuler, état du bot, bandeau en cas de raid ou de comptes signalés par Phaethon.
- **Côté membre** (`play/achievements`, `play/quests`, `play/jobs`, `play/changelog`) : pas de maquette, construites sur les motifs des pages d'administration (indicateurs, cartes de badges, lignes à filets) ; seule la base vérifie l'appartenance au serveur. Pages en lecture seule.
- **Hors panneau** : `/servers` (cartes, puis grille avec recherche au-delà de 8 serveurs), `/login`, 404 et `/verify/<jeton>`. Leurs styles, comme ceux des pages ci-dessus, sont dans `v2/styles/client.css`.
- **Lecture seule** : Presence (jours, activités), Activity (salles ouvertes, rafraîchie toutes les 10 s), Market (graphique en chandeliers `v2/candle-chart.tsx`, actions Casino ou Nasdaq 100, actionnaires).
- **Réglages en enregistrement automatique** (état dans l'en-tête, aucun bouton Enregistrer) : Jobs (+ tableau des 20 niveaux), Achievements, Auto-Mod, Onboarding (éditeur et aperçu Discord), Changelog (annonce + versions). Si une valeur est incomplète (salon manquant, message vide), la dernière version complète reste celle qui est envoyée.
- **Actions avec confirmation ou Annuler** : Modules (interrupteurs avec Annuler), Invites (réinitialisation confirmée dans une fenêtre).
- **Automation** (`/servers/<id>/automation`, éditeur plein écran à `…/automation/<id ou new>`) : liste (indicateurs, chaînes d'étapes, modèles) et éditeur de flux (React Flow pour la logique, présentation V2 dans `v2/automation/`). Les actions serveur de l'ancien panneau sont réutilisées. Le bouton « Test workflow » de la maquette n'existe pas : aucun moteur de test côté bot.
- **Embeds** (zone développeur, `/dev/embeds` et éditeur plein écran `/dev/embeds/<nom>`) : coque `app/dev/` (accent indigo, `v2/dev-nav.ts`). Même logique que l'ancien éditeur (`lib/embeds/`), présentation dans `v2/embeds/`. Pas de menu contextuel (raccourcis clavier et barre d'alignement à la place) ni d'onglet « Lien » (le format ne connaît que fichiers et données).
- **Communauté et progression** (Profiling, Social, Community tools, Random events, Tickets, Roles, Messages, XP & levels, Quests, Member history) : mêmes données et actions serveur que l'ancien panneau, styles propres à chaque page dans `v2/styles/pages.css` (portée `.pg-<page>`). Réglages en enregistrement automatique ; Roles et Messages enregistrent un élément existant au fil des changements et demandent un bouton « Create » pour un nouvel élément. Écarts avec les maquettes, faute de données ou d'action côté panneau : pas de « Close/Reopen » ni de « Send panel » (Tickets, le bot gère), pas de courbe de niveaux ni de récompenses par rôle (XP & levels), pas de « Clear history » (Member history, la lecture d'un historique est journalisée), pas de rotation des quêtes (Quests : réglage du fuseau et du plafond hebdomadaire seulement), « On arrival » reste dans Onboarding (Roles).
- **Sécurité et économie** (Anti-Raid, Moderation, Phaethon, Balance, Casino, Shop) : mêmes données et actions serveur que l'ancien panneau. Réglages en enregistrement automatique (règles Anti-Raid, auto-modération, règles de l'économie, réglages de la boutique) ; les actions ponctuelles (verrouillage, levée d'une sanction, bannissement, versement depuis la réserve, don d'objet, archivage) passent par une confirmation et un toast. Le curseur est partagé (`v2/range.tsx`). Écarts avec les maquettes : pas de plage de mise modifiable au Casino (les plafonds sont fixés par le bot ; la plage est affichée en lecture seule), dossier Phaethon et éditeur d'objet de la boutique dans une fenêtre (pas de maquette dédiée), l'édition d'un objet reste un formulaire complet avec bouton « Save item ».
- **Zone développeur** (Overview, Errors, Background jobs, Availability, Shards, Commands, Servers, Growth, Bug reports, To-Do, Database, Permissions, Embeds) : toutes sous `/dev/…`, mêmes chargeurs `lib/panel-db/developer` et mêmes actions serveur que l'ancien `/dev`. `v2/dev-page.tsx` (`DevPage` : chargement, bandeau d'erreur, heure de lecture dans l'en-tête) joue le rôle de `GuildPage`. Les actions (résoudre un rapport, déplacer une tâche, changer les permissions) se font avec un toast et Annuler. Écarts avec les maquettes : To-Do choisit une date d'échéance sans heure (fin de journée UTC, l'heure déjà enregistrée est conservée si le jour ne change pas), Commands marque les jours où 10 % des exécutions ou plus ont échoué (le graphique n'a qu'une série), Permissions enregistre à chaque changement (pas de bouton).
- Aides communes : `v2/guild-page.tsx` (`GuildPage` : accès, chargement, bandeau d'erreur ; `header={false}` pour les pages dont la vue cliente dessine son en-tête avec l'état d'enregistrement), `Meter`, `Tag`, `RoleChips`, `ChannelDropdown`, `Textarea`, `Releases`, `AchievementRows`, `JobLevels`, `AutoRefresh`. `GuildPage` n'est **pas** dans le barrel `@/v2` (il importe du code serveur) : l'importer depuis `@/v2/guild-page`.

## Animations des chiffres

Les indicateurs (`KpiStrip`) comptent de zéro à leur valeur avec un flou qui se dissipe (`v2/count-up.tsx`, reprise de `cnt`/`blr` des maquettes : 1,5 s, décalage de 80 ms par indicateur, une seule fois à l'arrivée), sauf sous `prefers-reduced-motion`.

## Suite

Les règles de `CLAUDE.md` (panneau sans secret de base, fonctions `panel_*`, Next.js 16, etc.) restent valables.

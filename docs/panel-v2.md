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

## Étapes suivantes (non commencées)

1. Lire le « MIGRATION BRIEF » de `AGENTS.md`.
2. Brancher `tokens.css` et les polices (Schibsted Grotesk, Martian Mono) dans `apps/panel`.
3. Traduire les composants (shell, palette de commandes, toasts, switch, dropdown…) puis les pages, en gardant les fonctions `panel_*` existantes.
4. Retirer l'ancien panneau une fois la parité atteinte.

Les règles de `CLAUDE.md` (panneau sans secret de base, fonctions `panel_*`, Next.js 16, etc.) restent valables pour la V2.

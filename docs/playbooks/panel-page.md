---
description: Ajouter une page au panneau en suivant le design et les conventions
argument-hint: <route> "<Titre>"
---

# Ajouter une page au panneau

Arguments : `$ARGUMENTS`.

1. Lire `apps/panel/node_modules/next/dist/docs/` pour tout ce qui touche à Next 16 ; ne pas se fier à la mémoire.
2. Créer `apps/panel/src/app/servers/[guildId]/<route>/page.tsx` (composant serveur : `metadata`, `GuildPage`, vue ; pages de membre : `.../play/<route>/`) en copiant la structure d'une page existante (`anti-raid`, `moderation`).
3. Ajouter la page à `src/v2/client-nav.ts` (groupe, icône ; le `slug` est relatif à `/servers/<id>/`) et à `SLUG_AREA` si elle est verrouillable.
4. Composants : les composants de `src/v2/` (lire `design/panel-v2/AGENTS.md`). Jetons dans `v2/styles/tokens.css`, jamais de couleur en dur. Éléments cliquables d'au moins 44 px, contraste 4,5:1, état jamais porté par la seule couleur. Textes en anglais.
5. Si la page a besoin de données : fiche `new-panel-fn.md`. Pas de bloc inventé : une section sans données n'est pas affichée.
6. `bun run verify --changed --full` et un contrôle visuel (fiche `local-stack.md`). Régénérer l'inventaire : `bun run inventory`.

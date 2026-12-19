---
description: Traquer les « jitters » du panneau (éléments qui bougent, clignotent ou se redimensionnent sans action) avec l'audit Playwright
---

# Stabilité de la mise en page du panneau

Aucun élément ne doit bouger, sauter ou changer de taille sans que l'utilisateur l'ait demandé.

## Lancer l'audit

1. `bun run dev:local` en arrière-plan (voir [local-stack.md](local-stack.md)).
2. `PLAYWRIGHT_DIR=<dossier contenant node_modules/playwright> bun tools/jitter-audit.ts` (options : `--only dashboard,/dev`, `--widths 390,1280`, `--max 40`, `--no-interact`). Code de sortie 1 s'il reste une violation.

Il parcourt chaque page à 390 et 1280 px et mesure : les décalages de mise en page au chargement (`layout-shift`, cible 0) ; les boîtes qui bougent (l'élément **et** ses voisins, tolérance 0,01 px) au survol, au focus clavier, à l'appui, au clic d'un onglet ou d'un interrupteur ; l'ouverture de chaque menu, sélecteur ou dialogue (la page derrière ne doit pas bouger, `clientWidth` non plus) ; les trois largeurs du menu (60, 240, 340 px) ; les conteneurs à défilement vertical sans `scrollbar-gutter: stable` ; le débordement horizontal.

Le test `apps/panel/src/lib/layout-stability.test.ts` (dans `bun test`) garde les causes les plus courantes : `transition-all`, déplacement ou échelle au survol, graisse de police qui change avec l'état, date formatée sans fuseau.

## Règles

- Bordures : toujours réservées (`border` transparent, `ring`, `outline` ou `box-shadow`), jamais 0 px puis 1 px.
- Graisse de police identique dans tous les états ; nombres en `tabular-nums` ; libellé qui change (« Save » / « Saving… ») : `components/kit/swap-label.tsx` (les deux textes occupent la même case).
- Survol et appui : couleur, opacité, ombre ou filtre ; jamais de `translate`/`scale` sur l'élément survolé.
- Animer `transform` et `opacity` seulement, avec les variables de `globals.css` (`--dur-fast`, `--dur`, `--dur-slow`, `--ease-out-strong`) ; `prefers-reduced-motion` les coupe toutes.
- Défilement : `html` réserve sa gouttière ; tout `overflow-y-auto` aussi (règle globale) ; dans la coque (`.app-shell`) la page ne défile jamais, seul `.app-content` défile.
- Dates et heures : toujours `timeZone: "UTC"` (le serveur et le navigateur doivent écrire la même chose).
- Squelettes : mêmes dimensions que le contenu qu'ils remplacent.

## Limites connues

- Le changement de largeur du menu (200 ms) fait réécrire le contenu à chaque image : voulu, c'est un redimensionnement demandé par l'utilisateur.
- Les info-bulles et le curseur des graphiques (Recharts) se déplacent avec la souris : exclus de l'audit.

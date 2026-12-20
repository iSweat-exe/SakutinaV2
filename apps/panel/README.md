# Sakutina : panneau d'administration

Panneau web du bot (Next.js 16, shadcn/ui, Tailwind 4), déployé sur Vercel. Un serveur s'ouvre à son propriétaire et aux membres qui ont la permission Administrateur ou Gérer le serveur (synchronisés par le bot), plus les entrées manuelles de `panel_admin`.

## Lancer

```bash
bun run dev:local               # base factice + faux bot + panneau (http://localhost:3000)
```

Connexion directe : `http://localhost:54321/__dev/login?as=owner` (ou `admin`, `stranger`). Sans session, le panneau renvoie vers `/login` (Discord via Supabase, puis `/auth/callback`).

### Brancher le vrai backend (Supabase + Discord)

1. Copier `.env.example` en `.env.local` et renseigner `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (valeurs publiques) et `BOT_API_URL`.
2. Dans Supabase (Authentication, URL Configuration), ajouter `http://localhost:3000/auth/callback` aux *Redirect URLs* ; le fournisseur Discord y est déjà actif.
3. `cd apps/panel && bun run dev`, ouvrir `http://localhost:3000`, « Continue with Discord ».

Toutes les lectures et écritures passent par les fonctions SQL `panel_*` avec la session de l'administrateur : aucun secret de base côté panneau, aucune table lue.

## Comment c'est fait

- **Données** : `src/lib/panel-db/<domaine>/` (une fonction `panel_*` = un lecteur, un schéma de validation, un test). `callPanelFunction` (`rpc.ts`) appelle la base avec la session de l'utilisateur.
- **Composants** : `src/components/ui/*` = sources shadcn ; les briques du produit sont dans `src/components/kit/`. Ajouter un composant shadcn : `bunx shadcn@latest add <nom>` (`components.json` est prêt), puis remplacer ses imports `lucide-react` par `runeicons-react`.
- **Pages** : `src/app/servers/[guildId]/<page>/` (une page serveur sous `<Suspense>` : `page.tsx` + `<page>-data.tsx` qui charge, la vue reçoit ses données en paramètres). La navigation est dans `src/components/shell/nav.ts`. Anciens liens `/servers/<id>/manage/<page>` : redirigés par `next.config.ts`.
- **Activity** : la page montre les salons ouverts. L'état des tables vit en mémoire dans le bot, qui en publie toutes les 15 s un instantané de simples compteurs (`activity_room`), lu par `panel_activity_rooms` ; une ligne non rafraîchie depuis 90 s est ignorée.
- **Qualité** : `bun run lint` (ESLint Next, `any` interdit), `bun run test`, `bun run build` ; le format (`bun fmt`) et `bun lint` se lancent à la racine (`bun run format:check`, `bun run lint`).

## Anti « IA slop » : ce qui a été corrigé et pourquoi

Signes récurrents du design généré et la réponse du panneau :

| Signe | Réponse |
| --- | --- |
| shadcn laissé à ses valeurs par défaut | Mêmes composants, **jetons à nous** (`globals.css`) : neutres chauds, un accent corail, rayon 0,5 rem |
| Police par défaut | Polices du produit (DM Sans, Bricolage Grotesque pour les titres, JetBrains Mono), auto-hébergées |
| Dégradé violet/bleu, aplat de dégradé sous la courbe | Aucun dégradé ; histogramme à aplats (plus honnête qu'une courbe lissée qui dépasse les valeurs) |
| Quatre cartes de chiffres identiques, pastille de tendance | Tuiles de chiffres (`components/kit/stat-tiles`) : une icône teintée par tuile, un chiffre, une étiquette courte ; variation écrite avec son signe |
| Tout dans des cartes ombrées, verre dépoli | Pas d'ombre, barre du haut pleine |
| Pastilles « Soon » partout | Pages absentes simplement grisées |
| Sous-titres qui répètent le titre, textes à rallonge | Supprimés ; un indice de réglage tient en quelques mots (≤ 40 caractères) |
| Interface de texte sans repère visuel | Chaque page a son icône, teintée par domaine (sécurité rose, économie ambre, communauté violet, progression sarcelle, configuration bleu/neutre) ; sections, pastilles et états vides du dossier `components/kit/` |
| Rouge d'accent confondu avec alerte/erreur | Accent réservé à l'action ; couleurs de données à part (bleu-gris, sarcelle) ; vert/rouge seulement pour succès/danger |

Thème clair et sombre : mêmes noms de jetons, valeurs réglées séparément (le sombre n'est pas le clair inversé). Contrastes mesurés : texte ≥ 15:1, texte secondaire ≥ 6,8:1, texte sur l'accent ≥ 6,3:1. Bascule dans la barre du haut, choix mémorisé, sombre par défaut.

## Mise en page des pages (hors tableau de bord)

- **Briques** (`src/components/kit/`) : `Section` (carte à en-tête icône), `StatTiles`, `IconTile`, `Pill` (pastille teintée), `Empty` (état vide). Teintes dans `tint.ts` et `globals.css` (`--tint-*`, clair et sombre).
- **Gabarits** : réglages en deux colonnes avec résumé collant (Anti-Raid), listes à gauche et réglages à droite (Modération), grilles de cartes pour les jeux, modules, objets, actions sociales et succès, classements avec rang et barre de part, historique en fil.
- Une teinte colore une icône, un texte ou une pastille, jamais un grand aplat. Le tableau de bord garde sa mise en page d'origine.

## Icônes : Rune Icons

Toutes les icônes viennent de [`runeicons-react`](https://www.runeicons.com/icons) (style `normal`, trait, couleur du texte) ; lucide est retiré. Les icônes n'acceptent que `size` (pas de `className`) : leur taille et leur couleur se règlent par le conteneur (`[&_svg]:size-4` des composants shadcn, ou un `<span>` autour). Le menu est dans `src/components/shell/nav.ts`. `components.json` garde `iconLibrary: "lucide"` (la CLI shadcn ne connaît pas Rune) : après un `shadcn add`, remplacer les imports `lucide-react` du composant ajouté.

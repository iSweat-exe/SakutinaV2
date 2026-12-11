# Sakutina Lab : panneau expérimental (shadcn/ui)

Essai d'un panneau dont l'interface n'utilise **que les composants par défaut de shadcn/ui** (thème `neutral`, aucune couleur ni composant maison). S'il est meilleur que `apps/panel`, il le remplacera ; sinon on le supprime.

**Local uniquement.** Aucun projet Vercel/Render ne le déploie, et `src/proxy.ts` répond 404 à tout en production (`NODE_ENV=production`).

## Lancer

```bash
bun run dev:lab                 # base factice + faux bot + lab (http://localhost:3001), sans le panneau actuel
bun run dev:local --lab         # tout : panneau actuel (3000) + lab (3001)
```

Connexion directe : `http://localhost:54321/__dev/login?as=owner&to=http://localhost:3001/servers`.
Sans session, le lab renvoie vers sa propre page `/login` (Discord via Supabase, puis `/auth/callback`). Il n'a plus besoin du panneau actuel pour se connecter.

### Brancher le vrai backend (Supabase + Discord)

1. Copier `.env.example` en `.env.local` et renseigner `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (valeurs publiques, les mêmes que le panneau) et `BOT_API_URL`.
2. Dans Supabase (Authentication, URL Configuration), ajouter `http://localhost:3001/auth/callback` aux *Redirect URLs* ; le fournisseur Discord y est déjà actif (même projet que le panneau).
3. `cd apps/panel-lab && bun run dev`, ouvrir `http://localhost:3001`, « Continue with Discord ».

Toutes les lectures et écritures passent par les fonctions SQL `panel_*` avec la session de l'administrateur (aucun secret de base côté lab). Le lab reste local : 404 en production.

## Comment c'est fait

- **Même données** : les lecteurs `panel_*` de `apps/panel/src/lib` ne sont pas copiés mais lus par l'alias de repli `@/* → ../panel/src/*` (`tsconfig.json`). Les règles de sécurité sont donc inchangées (aucun secret, aucune table).
- **App séparée** parce que shadcn définit les jetons `--color-card`, `--color-muted`, `--color-accent`, qui existent déjà dans le thème du panneau actuel : dans une même app ils se marcheraient dessus.
- **Composants** : `src/components/ui/*` = sources shadcn (button, card, badge, avatar, table, tabs, switch, sheet, dropdown-menu, tooltip, progress, alert, skeleton, scroll-area, separator, input). Ajouter les suivants avec `bunx shadcn@latest add <nom>` (`components.json` est prêt).
- **Pages** : liste des serveurs, tableau de bord, Anti-Raid, Balance, Progression (XP, succès, quêtes, métiers, historique), nouveautés, et les pages portées du panneau actuel : Modules (dont NSFW), Casino, Moderation, Phaethon, Shop, Market, Profiling, Social, Community tools, Random events, Activity (salons ouverts en direct). Toutes lisent les mêmes fonctions `panel_*` ; la barre du haut a le fil d'Ariane, la palette de commandes (Ctrl K) et la pastille d'état du bot. La page Activity montre les salons ouverts : l'état des tables vit en mémoire dans le bot, qui en publie toutes les 15 s un instantané de simples compteurs (`activity_room`), lu par `panel_activity_rooms` ; une ligne non rafraîchie depuis 90 s est ignorée. Les jeux de l'Activity partagent les réglages du Casino (carte « Activity »).

## Anti « IA slop » : ce qui a été corrigé et pourquoi

Signes récurrents du design généré (sources : articles et catalogues cités dans la PR) et la réponse du lab :

| Signe | Réponse |
| --- | --- |
| shadcn laissé à ses valeurs par défaut | Mêmes composants, **jetons à nous** (`globals.css`) : neutres chauds, un accent corail, rayon 0,5 rem |
| Police par défaut | Polices du produit (DM Sans, Bricolage Grotesque pour les titres, JetBrains Mono), auto-hébergées |
| Dégradé violet/bleu, aplat de dégradé sous la courbe | Aucun dégradé ; histogramme à aplats (plus honnête qu'une courbe lissée qui dépasse les valeurs) |
| Quatre cartes de chiffres identiques, pastille de tendance | Tuiles de chiffres (`components/kit/stat-tiles`) : une icône teintée par tuile, un chiffre, une étiquette courte ; variation écrite avec son signe |
| Tout dans des cartes ombrées, verre dépoli | Pas d'ombre, barre du haut pleine |
| Pastilles « Soon » partout, badge « Lab » | Pages absentes simplement grisées ; mot « lab » discret |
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

# Sakutina Lab : panneau expérimental (shadcn/ui)

Essai d'un panneau dont l'interface n'utilise **que les composants par défaut de shadcn/ui** (thème `neutral`, aucune couleur ni composant maison). S'il est meilleur que `apps/panel`, il le remplacera ; sinon on le supprime.

**Local uniquement.** Aucun projet Vercel/Render ne le déploie, et `src/proxy.ts` répond 404 à tout en production (`NODE_ENV=production`).

## Lancer

```bash
bun run dev:lab                 # base factice + faux bot + lab (http://localhost:3001), sans le panneau actuel
bun run dev:local --lab         # tout : panneau actuel (3000) + lab (3001)
```

Connexion directe : `http://localhost:54321/__dev/login?as=owner&to=http://localhost:3001/servers`.
Sans session, le lab renvoie vers la page de connexion (`LAB_LOGIN_URL`, par défaut celle du panneau actuel).

## Comment c'est fait

- **Même données** : les lecteurs `panel_*` de `apps/panel/src/lib` ne sont pas copiés mais lus par l'alias de repli `@/* → ../panel/src/*` (`tsconfig.json`). Les règles de sécurité sont donc inchangées (aucun secret, aucune table).
- **App séparée** parce que shadcn définit les jetons `--color-card`, `--color-muted`, `--color-accent`, qui existent déjà dans le thème du panneau actuel : dans une même app ils se marcheraient dessus.
- **Composants** : `src/components/ui/*` = sources shadcn (button, card, badge, avatar, table, tabs, switch, sheet, dropdown-menu, tooltip, progress, alert, skeleton, scroll-area, separator, input). Ajouter les suivants avec `bunx shadcn@latest add <nom>` (`components.json` est prêt).
- **Pages** : liste des serveurs, tableau de bord, Anti-Raid, Balance, Progression (XP, succès, quêtes, métiers, historique), nouveautés, et les pages portées du panneau actuel : Modules (dont NSFW), Casino, Moderation, Phaethon, Shop, Market, Profiling, Social, Community tools, Random events. Toutes lisent les mêmes fonctions `panel_*` ; la barre du haut a le fil d'Ariane, la palette de commandes (Ctrl K) et la pastille d'état du bot. L'Activity Discord n'a pas de page : son état vit en mémoire dans le bot, sans fonction `panel_*` ; ses jeux partagent les réglages du Casino (carte « Activity »).

## Anti « IA slop » : ce qui a été corrigé et pourquoi

Signes récurrents du design généré (sources : articles et catalogues cités dans la PR) et la réponse du lab :

| Signe | Réponse |
| --- | --- |
| shadcn laissé à ses valeurs par défaut | Mêmes composants, **jetons à nous** (`globals.css`) : neutres chauds, un accent corail, rayon 0,5 rem |
| Police par défaut | Polices du produit (DM Sans, Bricolage Grotesque pour les titres, JetBrains Mono), auto-hébergées |
| Dégradé violet/bleu, aplat de dégradé sous la courbe | Aucun dégradé ; histogramme à aplats (plus honnête qu'une courbe lissée qui dépasse les valeurs) |
| Quatre cartes de chiffres identiques, une icône par carte, pastille de tendance | Une seule bande de chiffres, sans icône, variation écrite avec son signe |
| Tout dans des cartes ombrées, verre dépoli | Pas d'ombre, barre du haut pleine |
| Pastilles « Soon » partout, badge « Lab » | Pages absentes simplement grisées ; mot « lab » discret |
| Sous-titres qui répètent le titre | Supprimés |
| Rouge d'accent confondu avec alerte/erreur | Accent réservé à l'action ; couleurs de données à part (bleu-gris, sarcelle) ; vert/rouge seulement pour succès/danger |

Thème clair et sombre : mêmes noms de jetons, valeurs réglées séparément (le sombre n'est pas le clair inversé). Contrastes mesurés : texte ≥ 15:1, texte secondaire ≥ 6,8:1, texte sur l'accent ≥ 6,3:1. Bascule dans la barre du haut, choix mémorisé, sombre par défaut.

## Icônes : Rune Icons

Toutes les icônes viennent de [`runeicons-react`](https://www.runeicons.com/icons) (style `normal`, trait, couleur du texte) ; lucide est retiré. Les icônes n'acceptent que `size` (pas de `className`) : leur taille et leur couleur se règlent par le conteneur (`[&_svg]:size-4` des composants shadcn, ou un `<span>` autour). Le menu est dans `src/components/shell/nav.ts`. `components.json` garde `iconLibrary: "lucide"` (la CLI shadcn ne connaît pas Rune) : après un `shadcn add`, remplacer les imports `lucide-react` du composant ajouté.

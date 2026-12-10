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
- **Pages** : liste des serveurs et tableau de bord (données réelles : chiffres avec tendance, courbe 24 h / 7 j / 30 j via `panel_activity_trend`, modération, modules, comptes signalés). Barre du haut : fil d'Ariane, palette de commandes (Ctrl K), pastille d'état du bot. Le menu liste les autres pages du panneau actuel, désactivées (« Soon »), à porter une par une.

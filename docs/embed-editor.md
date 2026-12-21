# Éditeur d'embeds : des images dessinées par des non-développeurs, branchées en une ligne

Une **image dynamique** du bot (carte de profil, bannière d'accueil, GIF animé…) est un *design* : un fichier JSON qui décrit un canvas et des calques. Des non-développeurs les dessinent dans le panneau (`/dev/embeds`), les développeurs et les IA les branchent ensuite dans une commande. Le dessin est fait par le moteur Rust (`packages/native`) ; `/me card` en est elle-même un design (`profile-card`).

## Le flux, du dessin au message

1. **Dessiner.** `bun run dev:local`, puis `http://localhost:3000/dev/embeds` (connexion : `http://localhost:54321/__dev/login?as=owner&to=/dev/embeds`). « New design », puis calques, texte, images, GIF, barres de progression. **Save** écrit `apps/bot/assets/embeds/<nom>.json` ; les images déposées vont dans `apps/bot/assets/embeds/media/`.
2. **Vérifier.** Le bouton « Preview with the real engine » dessine le design avec le vrai moteur Rust (aperçu automatique après chaque modification). Sans lui, l'éditeur affiche une approximation dans le navigateur (mêmes polices, mêmes boîtes et couleurs, pas identique au pixel). Hors de l'éditeur : `bun run embed render <nom> [--out fichier]`.
3. **Brancher.** Dans une commande :

   ```ts
   const embed = await renderEmbed(context, "profile-card", { member: interaction.member });
   if (embed) await respond(interaction, createPanel({ category: "profile", title: "Profil", images: [{ url: embed.url, description: "Carte" }] }), { files: [embed.file] });
   ```

   `renderEmbed` (`discord/embeds/render-embed.ts`) lit le design (validé, mis en cache), résout les variables **que le design utilise** depuis les services, dessine, et renvoie `{ file, url, rendered }` : `file` s'ajoute à `files`, `url` est le `attachment://…` à mettre dans une image du message. Il renvoie `null` sans addon natif (même mode dégradé que `/me card`) et lève `EmbedDesignError` si le design est absent ou invalide. Le nom du fichier suit le format : `.png`, ou `.gif` si le design est animé.
4. **Committer** le `.json` et les images avec la commande qui les utilise (une seule PR).

## Ce que sait faire l'éditeur

Une aide des raccourcis s'ouvre avec `?` (ou le bouton de la barre d'outils). L'essentiel :

- **Groupes** : `Ctrl+Alt+G` groupe la sélection, `Ctrl+Alt+Shift+G` dégroupe (`Ctrl+G` est pris par le navigateur) ; boutons de la barre, menu contextuel. Le groupe se déplace, se redimensionne (ses enfants suivent), tourne, se masque et se verrouille d'un bloc ; double-clic dessus pour éditer l'intérieur, `Échap` pour en sortir.
- **Calques** : icône par type, glisser-déposer pour réordonner **ou** déposer dans un groupe (trait d'insertion), animation de réordonnancement (désactivée avec `prefers-reduced-motion`), double-clic ou `F2` pour renommer, `Shift`/`Ctrl`+clic pour étendre la sélection, `Ctrl+]` / `Ctrl+[` (avec `Shift` : tout devant / derrière).
- **Position** : icônes d'alignement et de répartition (sur le canvas pour un seul calque, entre eux sinon).
- **Redimensionner** : `Shift` + poignée garde le ratio, `Alt` redimensionne depuis le centre, `Ctrl`/`Cmd` coupe l'aimantation pour ce redimensionnement (comme pour un déplacement ; le bouton « Guides » la coupe tout le temps).
- **Aimantation** : bords et centres du canvas et des autres calques, égalisation des espacements ; guides roses et distances pendant le geste ; seuil proportionnel au zoom ; désactivée par l'interrupteur « Snap » ou en maintenant `Ctrl`/`Cmd` pendant un déplacement.
- **Menu contextuel** (clic droit) sur un calque ou sur le fond (« Paste here »).
- **Champs numériques** : décimaux libres (`1.10`, `1,5`), validés à la sortie du champ ou avec `Entrée`.

La logique est dans des modules purs testés (`lib/embeds/geometry.ts`, `tree.ts` pour les groupes et l'ordre, `snap.ts`).

## Deux modes de l'éditeur

| Mode | Où | Ce qui est possible |
| --- | --- | --- |
| **Local** | `bun run dev:local` (variables `EMBED_EDITOR_LOCAL=1` et `EMBED_ENGINE_URL`, posées par la commande) | Lecture et écriture directes des fichiers du dépôt, images téléversées dans `media/`, aperçu par le vrai moteur. |
| **Import / export** | Le panneau déployé (Vercel : disque en lecture seule, pas d'addon) | Brouillons gardés dans le navigateur (`localStorage`), import de `.json` et d'images, export du `.json` et des images à committer. Les images restent en mémoire de l'onglet. L'éditeur le dit en haut de page. |

Les routes d'écriture (`/dev/embed-api/*`) refusent hors du mode local (`NODE_ENV=development` **et** `EMBED_EDITOR_LOCAL=1`) et exigent un développeur du bot (le garde de la mise en page ne protège pas une route). Noms de design et de fichier validés (pas de chemin), type de l'image vérifié sur ses premiers octets, 4 Mo au plus par image, écritures atomiques. Le panneau n'importe ni le bot ni l'addon : l'aperçu passe par un petit serveur local (`tools/dev-local/embed-engine.ts`, `127.0.0.1` seulement) lancé par `dev:local`, que la route `/dev/embed-api/preview` interroge.

## Format `EmbedDesign` v1

Défini et validé strictement dans `packages/embed-design` (TypeScript pur, sans entrée-sortie : importé par le bot **et** le panneau). Champs inconnus refusés.

```jsonc
{
  "version": 1,
  "name": "profile-card",                  // = nom du fichier ; minuscules, chiffres, tirets
  "width": 700, "height": 260,             // 16 à 2048
  "background": { "kind": "color", "color": "#14161a" },   // ou { "kind": "asset", "asset": "fond.png" }
  "layers": [ /* du bas vers le haut, 64 au plus (groupes et enfants compris) */ ]
}
```

Chaque calque a `id`, `name`, `x`, `y`, `w`, `h`, `rotation` (degrés, autour du centre), `visible`, `locked` et un `type` :

| Type | Champs propres |
| --- | --- |
| `rect` | `color`, `radius`, `gradient` (`null` ou `{ "to": "#…", "direction": "horizontal" \| "vertical" }`) |
| `text` | `text` (≤ 500 caractères, `{{variable}}`), `size`, `color`, `align`, et en option `font` (famille Google Fonts, ex. `"Roboto"`), `weight` (100 à 900, 400 par défaut), `italic`, `letterSpacing` (en % de `size` comme dans Figma, de −100 à 200, négatif = resserré, 0 par défaut). Sans `font`, la police embarquée Geist. `w` est la largeur de la boîte : le texte plus long est coupé par « … » ; la ligne de base est à 0,9 × `size` sous `y`. |
| `image` | `source` : `{ "kind": "asset", "asset": "logo.png" }` ou `{ "kind": "variable", "name": "member.avatar" }` ; `radius` (la moitié du côté = cercle). Remplit la boîte, recadrée au centre. |
| `gif` | `asset` (`.gif`), `radius` |
| `progress` | `value` : `{ "kind": "variable", "name": "activity.progress" }` ou `{ "kind": "fixed", "value": 0.5 }` ; `color`, `track`, `radius` (arrondi de la barre), `trackRadius` (arrondi de la piste), `borderWidth` et `borderColor` (anneau autour de la piste), `gradient` (dégradé de la barre, comme pour `rect`). Les quatre derniers sont facultatifs dans un fichier : absents, ils valent `radius`, `0`, `#ffffff` et `null`. |
| `group` | `children` : des calques (groupes compris, 4 niveaux d'imbrication au plus). Les `x`/`y` des enfants sont **relatifs au coin haut-gauche du groupe** ; la `rotation` du groupe tourne tous les enfants autour de son centre ; `visible: false` cache tout le groupe. La boîte du groupe (`x`, `y`, `w`, `h`) est le cadre que montre l'éditeur (il épouse ses enfants) ; le moteur ne voit que les enfants aplatis par `composeDesign`. Les identifiants sont uniques dans tout le design. |

Les nombres (`x`, `y`, `w`, `h`, `radius`, `size`…) sont des **décimaux finis** (`1.1`, pas seulement des entiers) ; seuls la largeur et la hauteur du canvas sont entières. Le moteur reçoit des coordonnées `f32` ; l'image finale est posée au pixel entier le plus proche.

Couleurs : `#RRGGBB` ou `#RRGGBBAA`. Images : fichiers de `media/` (`png`, `jpg`, `webp`, `gif`, nom simple, jamais de chemin).

### GIF animé

Un design qui a au moins un calque `gif` visible (ou un fond `.gif`) produit un **GIF animé** ; sinon un PNG. Les autres calques restent fixes sur toutes les images ; plusieurs GIF : la durée du plus long, chacun boucle. Plafonds (appliqués par le moteur Rust et signalés par l'éditeur) : canvas de 512 px de côté au plus, 60 images, 5 s, 8 Mo de sortie, 4 Mo par GIF d'entrée. Un GIF d'entrée trop long est coupé à 5 s.

## Polices (Google Fonts)

L'inspecteur d'un texte propose le catalogue complet de Google Fonts (environ 2 000 familles) : recherche, catégories, nom de chaque famille dans sa propre police, graisses et italique selon ce que la famille offre. La liste est figée dans le dépôt (`packages/embed-design/src/google-fonts.json` : noms, catégories, graisses, pas les fichiers) ; `bun run embed fonts-update` la rafraîchit depuis `github.com/google/fonts`. L'aperçu navigateur charge la police par la feuille de style `fonts.googleapis.com/css2` à la sélection ; le bot et l'aperçu du vrai moteur téléchargent le fichier TTF à la demande et le gardent sur disque (`FONT_CACHE_DIR`, voir `docs/architecture.md`). Un design ne charge que les polices de ses textes visibles. Une police introuvable ou trop grosse retombe sur Geist.

## Données d'aperçu : votre propre profil

« Preview data » préremplit l'aperçu avec **vos** données plutôt que des exemples : nom d'affichage, pseudo, avatar, date de création du compte (dérivée de l'identifiant Discord), et, pour le serveur choisi parmi ceux que le bot partage avec vous, niveau, XP, messages et vocal (30 jours, comme `/me card`), portefeuille, banque, rang, niveaux de métiers, nom, icône et nombre de membres du serveur. Ce qui manque garde son exemple (serveur « Example server » pour n'utiliser que le nom et l'avatar) ; « Reset to sample » annule vos retouches manuelles. La lecture passe par `panel_dev_embed_samples()` (réservée aux développeurs, identité tirée de `auth.identities`, uniquement **vos** lignes) ; ces valeurs restent dans le navigateur, rien n'est écrit dans un design. L'avatar est téléchargé par la route d'aperçu (`cdn.discordapp.com` seulement, 2 Mo) pour le vrai moteur. En `dev:local`, Mika a un profil de démonstration (`tools/dev-local/seed/developer-profile.ts`). Le formatage (`valuesFromFacts`, `packages/embed-design/src/profile-values.ts`) est le même que celui des résolveurs du bot, un test les garde alignés.

## Variables dynamiques

Catalogue unique : `packages/embed-design/src/variables.ts` (nom, libellé, type `text` / `number` / `image` / `ratio`, exemple de prévisualisation). `bun run embed variables` les liste. Dans un texte : `{{economy.wallet}}` ; un ratio (0 à 1) s'affiche en pourcentage et pilote une barre de progression.

| Groupe | Variables |
| --- | --- |
| Profil Discord | `member.username`, `member.displayName`, `member.avatar`, `member.banner`, `member.topRole`, `member.createdAt`, `member.joinedAt` |
| Économie | `economy.wallet`, `economy.bank`, `economy.netWorth`, `economy.rank` (parmi les 100 premiers, sinon « — ») |
| Activité et progression | `activity.messages`, `activity.voiceMinutes`, `activity.voiceTime`, `activity.level`, `activity.xp`, `activity.xpNext`, `activity.progress` (ratio) |
| Serveur et métiers | `server.name`, `server.icon`, `server.memberCount`, `server.currency`, `inventory.count`, `jobs.<métier>.level`, `jobs.<métier>.xp`, `social.partnerLine` (« Partenaire : Nom » quand le membre est marié et le mariage ouvert, vide sinon) |

Les nombres sont formatés comme `/me card` (`discord/formatting.ts`). Une variable image absente (pas de bannière, téléchargement échoué) fait disparaître son calque.

### Ajouter une variable

1. L'ajouter à `VARIABLES` (`packages/embed-design/src/variables.ts`) avec un exemple. L'éditeur et la validation la connaissent aussitôt.
2. Apprendre à son groupe de `discord/embeds/resolvers.ts` à la remplir (un résolveur par groupe : il ne tourne que si le design lit une de ses variables, et un résolveur en échec laisse ses variables vides sans casser le rendu). Une donnée d'un nouveau service : ajouter le service à `EmbedServices`.
3. Un test dans `test/discord/embeds/resolvers.test.ts`.

Un nouveau métier s'ajoute à `PROFESSIONS` du paquet (un test du bot vérifie qu'il est égal au catalogue du jeu).

## Où est le code

| Quoi | Où |
| --- | --- |
| Format, validation, catalogue, composition (`composeDesign`) | `packages/embed-design` |
| Moteur : calques, dégradé, rotation, GIF animé, polices | `packages/native/src/scene.rs`, `src/draw/`, `src/bindings/scene.rs`, `index.ts` |
| Polices Google Fonts (catalogue, chargeur) | `packages/embed-design/src/fonts.ts`, `apps/bot/src/app/font-loader.ts`, `apps/panel/src/v2/embeds/font-picker.tsx` |
| Lecture des fichiers, cache | `apps/bot/src/app/embed-library.ts` (rechargé à chaque modification hors production) |
| Résolution des variables, `renderEmbed` | `apps/bot/src/discord/embeds/` ; `domain/images/embed-library.ts` (dessin pur) |
| Éditeur | `apps/panel/src/v2/embeds/`, modèle pur testé `apps/panel/src/lib/embeds/` (`model.ts` réexporte `geometry`, `tree`, `snap`) |
| Routes de l'éditeur | `apps/panel/src/app/dev/embed-api/` |
| Aperçu réel et script | `tools/dev-local/embed-engine.ts`, `tools/embed.ts` |

L'éditeur est du DOM et du SVG maison (pas de bibliothèque de canvas) : des boîtes positionnées, une surcouche de poignées, du zoom par `transform`. Les calques ne sont que des rectangles, du texte et des images : une bibliothèque de canvas (Konva, Fabric) ajouterait plusieurs centaines de Ko pour ce qu'une centaine de lignes de géométrie testée fait ici.

## Limites connues

- L'aperçu navigateur est une approximation (césure du texte, rendu des polices) ; seul l'aperçu du vrai moteur fait foi.
- La rotation est appliquée par le moteur sur le calque déjà dessiné : ce qui sort du canvas avant la rotation est rogné.
- Redimensionner un groupe étire ses enfants (rectangles, images, textes) sans les cisailler : un enfant tourné dans un groupe étiré de façon non proportionnelle n'est qu'approché.
- La barre de progression se remplit toujours de gauche à droite.
- Pas de texte sur plusieurs lignes ni de retour à la ligne automatique.
- Polices : une police de plus de 2 Mo (ex. Noto Sans JP), indisponible ou invalide est remplacée par Geist ; les glyphes absents d'une police (emoji…) sont dessinés comme des espaces.
- Les images du mode import / export ne survivent pas à un rechargement de l'onglet.
- Renommer un design ne met pas à jour le code qui l'utilise (l'éditeur le rappelle).

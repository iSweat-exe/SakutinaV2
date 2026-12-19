# Éditeur d'embeds : des images dessinées par des non-développeurs, branchées en une ligne

Une **image dynamique** du bot (carte de profil, bannière d'accueil, GIF animé…) est un *design* : un fichier JSON qui décrit un canvas et des calques. Des non-développeurs les dessinent dans le panneau (`/dev/embeds`), les développeurs et les IA les branchent ensuite dans une commande. Le dessin est fait par le même moteur Rust (`packages/native`) que `/me card`.

## Le flux, du dessin au message

1. **Dessiner.** `bun run dev:local`, puis `http://localhost:3000/dev/embeds` (connexion : `http://localhost:54321/__dev/login?as=owner&to=/dev/embeds`). « New design », puis calques, texte, images, GIF, barres de progression. **Save** écrit `apps/bot/assets/embeds/<nom>.json` ; les images déposées vont dans `apps/bot/assets/embeds/media/`.
2. **Vérifier.** Le bouton « Preview with the real engine » dessine le design avec le vrai moteur Rust (aperçu automatique après chaque modification). Sans lui, l'éditeur affiche une approximation dans le navigateur (même police Geist, mêmes boîtes et couleurs, pas identique au pixel). Hors de l'éditeur : `bun run embed render <nom> [--out fichier]`.
3. **Brancher.** Dans une commande :

   ```ts
   const embed = await renderEmbed(context, "profile-card", { member: interaction.member });
   if (embed) await respond(interaction, createPanel({ category: "profile", title: "Profil", images: [{ url: embed.url, description: "Carte" }] }), { files: [embed.file] });
   ```

   `renderEmbed` (`discord/embeds/render-embed.ts`) lit le design (validé, mis en cache), résout les variables **que le design utilise** depuis les services, dessine, et renvoie `{ file, url, rendered }` : `file` s'ajoute à `files`, `url` est le `attachment://…` à mettre dans une image du message. Il renvoie `null` sans addon natif (même mode dégradé que `/me card`) et lève `EmbedDesignError` si le design est absent ou invalide. Le nom du fichier suit le format : `.png`, ou `.gif` si le design est animé.
4. **Committer** le `.json` et les images avec la commande qui les utilise (une seule PR).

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
  "layers": [ /* du bas vers le haut, 64 au plus */ ]
}
```

Chaque calque a `id`, `name`, `x`, `y`, `w`, `h`, `rotation` (degrés, autour du centre), `visible`, `locked` et un `type` :

| Type | Champs propres |
| --- | --- |
| `rect` | `color`, `radius`, `gradient` (`null` ou `{ "to": "#…", "direction": "horizontal" \| "vertical" }`) |
| `text` | `text` (≤ 500 caractères, `{{variable}}`), `size`, `color`, `align`. `w` est la largeur de la boîte : le texte plus long est coupé par « … » ; la ligne de base est à 0,9 × `size` sous `y`. |
| `image` | `source` : `{ "kind": "asset", "asset": "logo.png" }` ou `{ "kind": "variable", "name": "member.avatar" }` ; `radius` (la moitié du côté = cercle). Remplit la boîte, recadrée au centre. |
| `gif` | `asset` (`.gif`), `radius` |
| `progress` | `value` : `{ "kind": "variable", "name": "activity.progress" }` ou `{ "kind": "fixed", "value": 0.5 }` ; `color`, `track`, `radius` |

Couleurs : `#RRGGBB` ou `#RRGGBBAA`. Images : fichiers de `media/` (`png`, `jpg`, `webp`, `gif`, nom simple, jamais de chemin).

### GIF animé

Un design qui a au moins un calque `gif` visible (ou un fond `.gif`) produit un **GIF animé** ; sinon un PNG. Les autres calques restent fixes sur toutes les images ; plusieurs GIF : la durée du plus long, chacun boucle. Plafonds (appliqués par le moteur Rust et signalés par l'éditeur) : canvas de 512 px de côté au plus, 60 images, 5 s, 8 Mo de sortie, 4 Mo par GIF d'entrée. Un GIF d'entrée trop long est coupé à 5 s.

## Variables dynamiques

Catalogue unique : `packages/embed-design/src/variables.ts` (nom, libellé, type `text` / `number` / `image` / `ratio`, exemple de prévisualisation). `bun run embed variables` les liste. Dans un texte : `{{economy.wallet}}` ; un ratio (0 à 1) s'affiche en pourcentage et pilote une barre de progression.

| Groupe | Variables |
| --- | --- |
| Profil Discord | `member.username`, `member.displayName`, `member.avatar`, `member.banner`, `member.topRole`, `member.createdAt`, `member.joinedAt` |
| Économie | `economy.wallet`, `economy.bank`, `economy.netWorth`, `economy.rank` (parmi les 100 premiers, sinon « — ») |
| Activité et progression | `activity.messages`, `activity.voiceMinutes`, `activity.voiceTime`, `activity.level`, `activity.xp`, `activity.xpNext`, `activity.progress` (ratio) |
| Serveur et métiers | `server.name`, `server.icon`, `server.memberCount`, `server.currency`, `inventory.count`, `jobs.<métier>.level`, `jobs.<métier>.xp` |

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
| Moteur : calques, dégradé, rotation, GIF animé | `packages/native/src/scene.rs`, `src/bindings/scene.rs`, `index.ts` |
| Lecture des fichiers, cache | `apps/bot/src/app/embed-library.ts` (rechargé à chaque modification hors production) |
| Résolution des variables, `renderEmbed` | `apps/bot/src/discord/embeds/` ; `domain/images/embed-library.ts` (dessin pur) |
| Éditeur | `apps/panel/src/components/dev/embeds/`, modèle pur testé `apps/panel/src/lib/embeds/model.ts` |
| Routes de l'éditeur | `apps/panel/src/app/dev/embed-api/` |
| Aperçu réel et script | `tools/dev-local/embed-engine.ts`, `tools/embed.ts` |

L'éditeur est du DOM et du SVG maison (pas de bibliothèque de canvas) : des boîtes positionnées, une surcouche de poignées, du zoom par `transform`. Les calques ne sont que des rectangles, du texte et des images : une bibliothèque de canvas (Konva, Fabric) ajouterait plusieurs centaines de Ko pour ce qu'une centaine de lignes de géométrie testée fait ici.

## Limites connues

- L'aperçu navigateur est une approximation (césure du texte, rendu des polices) ; seul l'aperçu du vrai moteur fait foi.
- La rotation est appliquée par le moteur sur le calque déjà dessiné : ce qui sort du canvas avant la rotation est rogné.
- Pas de texte sur plusieurs lignes ni de retour à la ligne automatique ; une seule police (Geist).
- Les images du mode import / export ne survivent pas à un rechargement de l'onglet.
- Renommer un design ne met pas à jour le code qui l'utilise (l'éditeur le rappelle).

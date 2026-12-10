---
description: Ajouter une commande Discord (fichier, enregistrement, textes, tests) avec le générateur
argument-hint: <section> <nom> [--role member|moderator|admin|owner] [--description "..."]
---

# Ajouter une commande Discord

Arguments : `$ARGUMENTS` (par exemple `economy shop --role member --description "Voir la boutique"`).

1. Sections existantes et commandes déjà là : `docs/inventory.md` (« Commandes Discord »). Ne pas dupliquer l'existant.
2. Lancer `bun run new command $ARGUMENTS`. Le générateur crée le fichier, l'enregistre dans la section, ajoute les textes à `discord/messages/<domaine>.ts` (le fichier est créé et branché dans `messages.ts` s'il n'existe pas), un test, et met à jour `test/discord/commands/registry.test.ts`.
3. Écrire le vrai comportement dans le fichier créé (options : `.addStringOption(...)` etc.). Règles : textes français dans `discord/messages/`, réponse via `ui/replies.ts`, rôle minimal adapté (sanction = modérateur ou plus ; données sur les autres membres = admin), garde-fous de hiérarchie pour toute modération (voir `commands/moderation/shared.ts`), jamais de contenu de message conservé.
4. Compléter le test généré pour couvrir le comportement réel (cas nominal, refus de rôle, cas limites) avec les fakes de `test/support/fakes.ts`.
5. `bun run verify --changed`.
6. Rien à publier à la main : le bot republie ses commandes au démarrage quand elles ont changé (sauf si `REGISTER_COMMANDS_ON_START=false`). Ne pas lancer `bun run commands:register` soi-même.

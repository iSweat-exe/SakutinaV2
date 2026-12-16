import type { ChatInputCommandInteraction, MessageComponentInteraction } from "discord.js";

import type { HandlerContext } from "@/discord/handler-context.ts";
import { farmingHandler } from "@/discord/professions/farm.ts";
import { fishingHandler } from "@/discord/professions/fishing-flow.ts";

/**
 * Le jeu propre à un métier. Tout le reste (accès, inventaire, vente, prix, commandes `/job`) est commun : ajouter un
 * métier = sa définition dans `domain/professions/` + un gestionnaire ici (ses composants s'enregistrent dans
 * `discord/components/index.ts`). `test/discord/professions/handlers.test.ts` vérifie que chaque métier du catalogue a le sien.
 */
export type ProfessionHandler = Readonly<{
  professionId: string;
  /** Ouvre le jeu du métier : réponse à `/job play` ou au bouton du sélecteur de métier. */
  play: (interaction: ChatInputCommandInteraction | MessageComponentInteraction, context: HandlerContext) => Promise<void>;
}>;

/** Seule liste des gestionnaires de jeu des métiers. */
export const professionHandlers: readonly ProfessionHandler[] = [farmingHandler, fishingHandler];

export const handlerOf = (professionId: string): ProfessionHandler | undefined =>
  professionHandlers.find((handler) => handler.professionId === professionId);

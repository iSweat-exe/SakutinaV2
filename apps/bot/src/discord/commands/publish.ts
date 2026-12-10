import { Routes, type REST } from "discord.js";

import { applicationCommands } from "@/discord/commands/index.ts";
import { logger } from "@/shared/logger.ts";

/**
 * Les commandes telles que Discord les reçoit : sur un serveur seulement, sauf les groupes déclarés `directMessages`
 * (`/interact`), aussi proposés en message privé et à l'installation sur un compte (voir `buildApplicationCommands`).
 */
export function commandPayload() {
  return applicationCommands();
}

type Json = unknown;

/**
 * Vrai si `current` contient tout ce que dit `wanted` : chaque clé voulue y est, avec la même valeur. Discord ajoute ses
 * propres champs (identifiant, version…) : on ne compare que ce que nous envoyons. Un tableau doit avoir la même taille.
 */
export function covers(wanted: Json, current: Json): boolean {
  if (Array.isArray(wanted)) {
    return Array.isArray(current) && current.length === wanted.length && wanted.every((item, index) => covers(item, current[index]));
  }

  if (typeof wanted === "object" && wanted !== null) {
    return (
      typeof current === "object" &&
      current !== null &&
      !Array.isArray(current) &&
      Object.entries(wanted).every(([key, value]) => value === undefined || covers(value, (current as Record<string, Json>)[key]))
    );
  }

  return wanted === current;
}

export type PublishResult = Readonly<{ published: boolean; commands: number; legacyRemoved: boolean }>;

type PublishOptions = Readonly<{
  rest: Pick<REST, "get" | "put">;
  applicationId: string;
  /** Serveur de l'époque mono-serveur : ses anciennes commandes sont retirées (elles feraient doublon). */
  legacyGuildId?: string | null;
  /** Publie même si Discord a déjà les mêmes commandes (`bun run commands:register`). */
  force?: boolean;
}>;

/** Type Discord d'une commande « point d'entrée » : créée par Discord à l'activation des Activités, jamais par nous. */
const PRIMARY_ENTRY_POINT = 4;

const isEntryPoint = (command: Json): boolean => typeof command === "object" && command !== null && (command as { type?: unknown }).type === PRIMARY_ENTRY_POINT;

/**
 * Publie les slash commands pour tous les serveurs. Sans `force`, ne touche à rien quand Discord a déjà exactement les
 * mêmes commandes : un redémarrage ne coûte alors qu'une lecture. Une publication remplace toutes les commandes.
 *
 * Le point d'entrée de l'Activity (lanceur dans la manette) appartient à Discord : un remplacement en bloc qui l'omet
 * est refusé. Il est donc lu à chaque fois (même avec `force`), laissé de côté pour la comparaison, et renvoyé tel quel.
 */
export async function publishCommands({ rest, applicationId, legacyGuildId = null, force = false }: PublishOptions): Promise<PublishResult> {
  const body = commandPayload();
  const current = (await rest.get(Routes.applicationCommands(applicationId))) as Json[];
  const entryPoints = current.filter(isEntryPoint);
  const upToDate = !force && covers(body, current.filter((command) => !isEntryPoint(command)));

  if (!upToDate) {
    await rest.put(Routes.applicationCommands(applicationId), { body: [...body, ...entryPoints] });
    logger.info("Global commands registered", { commands: body.map((command) => command.name), entryPoints: entryPoints.length });
  }

  let legacyRemoved = false;

  if (legacyGuildId) {
    const route = Routes.applicationGuildCommands(applicationId, legacyGuildId);
    const hasLegacy = force || ((await rest.get(route)) as Json[]).length > 0;

    if (hasLegacy) {
      await rest.put(route, { body: [] });
      legacyRemoved = true;
      logger.info("Legacy guild commands removed", { guildId: legacyGuildId });
    }
  }

  return { published: !upToDate, commands: body.length, legacyRemoved };
}

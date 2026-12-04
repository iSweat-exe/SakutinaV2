import type { Client } from "discord.js";

import { logger } from "@/shared/logger.ts";

/** Longueur maximale de la description d'une application chez Discord (la bio du bot, « À propos de moi »). */
export const BIO_LIMIT = 400;

/** La dernière ligne de la bio : « Version 0.1.0 » ou « Version 0.1.0 (a1b2c3d) ». */
export function versionLine(version: string, commit: string | null = null): string {
  return commit ? `Version ${version} (${commit.slice(0, 7)})` : `Version ${version}`;
}

/** Une ligne de version que nous avons écrite, en fin de bio (avec la ligne vide qui la précède). */
const VERSION_AT_END = /(?:\n{1,2}|^)Version \d[^\n]*$/;

/**
 * La bio avec `line` en dernière ligne : l'ancienne ligne de version est remplacée, le reste du texte (écrit dans le
 * portail développeur) est gardé tel quel, et raccourci seulement si le tout dépasse la limite de Discord.
 */
export function bioWithVersion(bio: string | null, line: string): string {
  const base = (bio ?? "").replace(VERSION_AT_END, "").trimEnd();

  if (!base) {
    return line;
  }

  const room = BIO_LIMIT - line.length - 2;

  return `${base.length > room ? `${base.slice(0, Math.max(0, room - 1)).trimEnd()}…` : base}\n\n${line}`;
}

/**
 * Met le numéro de version dans la bio du bot. Ne modifie rien si la bio le dit déjà : un redémarrage sans nouvelle
 * version n'appelle pas Discord pour écrire. Un échec est seulement journalisé.
 */
export async function syncBotBio(client: Client<true>, version: string, commit: string | null): Promise<boolean> {
  try {
    const application = await client.application.fetch();
    const description = bioWithVersion(application.description, versionLine(version, commit));

    if (description === (application.description ?? "")) {
      return false;
    }

    await application.edit({ description });
    logger.info("Bot bio updated", { version });

    return true;
  } catch (error) {
    logger.warn("Could not update the bot bio", { error: error instanceof Error ? error.message : String(error) });

    return false;
  }
}

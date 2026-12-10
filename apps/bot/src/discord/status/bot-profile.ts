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

export type BioSync = "updated" | "current" | "failed";

/**
 * Met le numéro de version dans la bio du bot. Ne modifie rien si la bio le dit déjà : un redémarrage sans nouvelle
 * version n'appelle pas Discord pour écrire. Un échec est seulement journalisé.
 */
export async function syncBotBioOnce(client: Client<true>, version: string, commit: string | null): Promise<BioSync> {
  try {
    const application = await client.application.fetch();
    const line = versionLine(version, commit);
    const description = bioWithVersion(application.description, line);

    if (description === (application.description ?? "")) {
      logger.info("Bot bio already up to date", { version: line });

      return "current";
    }

    await application.edit({ description });
    logger.info("Bot bio updated", { version: line });

    return "updated";
  } catch (error) {
    logger.warn("Could not update the bot bio", { error: error instanceof Error ? error.message : String(error) });

    return "failed";
  }
}

/** Vrai si la bio vient d'être réécrite (faux si elle était déjà à jour ou si Discord a refusé). */
export async function syncBotBio(client: Client<true>, version: string, commit: string | null): Promise<boolean> {
  return (await syncBotBioOnce(client, version, commit)) === "updated";
}

/** Délais entre deux essais quand Discord refuse l'écriture (limite de débit sur plusieurs déploiements rapprochés). */
export const BIO_RETRY_DELAYS_MS: readonly number[] = [30_000, 5 * 60_000, 15 * 60_000, 60 * 60_000, 3 * 60 * 60_000];

/**
 * Écrit la version dans la bio et, si Discord refuse, réessaie après un délai de plus en plus long : un échec au
 * démarrage ne laisse plus la bio sur une vieille version jusqu'au prochain déploiement.
 */
export async function keepBotBioInSync(
  client: Client<true>,
  version: string,
  commit: string | null,
  wait: (ms: number) => Promise<void> = (ms) => new Promise((resolve) => setTimeout(resolve, ms).unref()),
  delays: readonly number[] = BIO_RETRY_DELAYS_MS,
): Promise<BioSync> {
  let result = await syncBotBioOnce(client, version, commit);

  for (const delay of delays) {
    if (result !== "failed") {
      break;
    }

    await wait(delay);
    result = await syncBotBioOnce(client, version, commit);
  }

  return result;
}

import type { SendableChannels } from "discord.js";

import { announceLevelUps } from "@/discord/progress/announce.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import type { AutoXpSource } from "@/domain/progress/progress-types.ts";
import { logger } from "@/shared/logger.ts";

/**
 * XP d'un message ou d'une réaction : donnée par `ProgressService` (délai, gain dégressif, plafond du jour), puis un
 * niveau franchi est annoncé dans le salon si le serveur l'a voulu. Une erreur n'arrête jamais le traitement de
 * l'événement : elle est journalisée.
 */
export async function awardAutoXp(
  context: Pick<HandlerContext, "progressService" | "guildService">,
  guildId: string,
  memberId: string,
  source: AutoXpSource,
  channel: Readonly<{ isSendable?: () => boolean }> | null,
): Promise<void> {
  try {
    // Le compteur des succès avance à chaque message ou réaction, que le gain d'XP soit freiné ou non.
    context.progressService.note(guildId, memberId, source === "message" ? "messages" : "reactions");
    const gain = await context.progressService.autoXp(guildId, memberId, source);

    if (!gain || gain.levelUps.length === 0 || !channel?.isSendable?.()) {
      return;
    }

    if ((await context.progressService.settings(guildId)).announceLevelUp) {
      await announceLevelUps(channel as SendableChannels, memberId, gain, (await context.guildService.settings(guildId)).currencyName);
    }
  } catch (error) {
    logger.warn("Automatic XP failed", { guildId, source, error: error instanceof Error ? error.message : String(error) });
  }
}

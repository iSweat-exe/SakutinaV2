import { ChannelType, type Client } from "discord.js";

import type { ProgressService } from "@/domain/progress/progress-service.ts";
import { logger } from "@/shared/logger.ts";

/**
 * Passage d'une minute : chaque membre en vocal qui n'est pas seul, pas sourd et pas dans le salon AFK gagne l'XP d'une
 * minute de vocal (avec les mêmes freins que les messages : gain dégressif, plafond du jour). Un serveur qui n'a pas
 * ouvert la progression n'est pas touché.
 */
export function createVoiceXpRunner({
  client,
  progressService,
}: Readonly<{ client: Client; progressService: ProgressService }>): () => Promise<void> {
  return async () => {
    for (const guild of client.guilds.cache.values()) {
      if (!(await progressService.settings(guild.id)).enabled) {
        continue;
      }

      for (const channel of guild.channels.cache.values()) {
        if (
          (channel.type !== ChannelType.GuildVoice && channel.type !== ChannelType.GuildStageVoice) ||
          channel.id === guild.afkChannelId
        ) {
          continue;
        }

        const humans = [...channel.members.values()].filter((member) => !member.user.bot);

        if (humans.length < 2) {
          continue;
        }

        for (const member of humans) {
          if (member.voice.deaf) {
            continue;
          }

          progressService.note(guild.id, member.id, "voice_minutes");
          await progressService
            .autoXp(guild.id, member.id, "voice")
            .catch((error: unknown) =>
              logger.warn("Voice XP failed", { guildId: guild.id, error: error instanceof Error ? error.message : String(error) }),
            );
        }
      }
    }
  };
}

import { ChannelType, type Client, type Guild } from "discord.js";

import type { ProgressService } from "@/domain/progress/progress-service.ts";
import { forEachConcurrent, GUILD_JOB_CONCURRENCY } from "@/shared/concurrency.ts";
import { logger } from "@/shared/logger.ts";

type Speaker = Readonly<{ guildId: string; memberId: string }>;

/** Les membres qui gagnent de l'XP vocale sur ce serveur : pas seuls, pas sourds, hors salon AFK. */
function speakersOf(guild: Guild): readonly Speaker[] {
  const speakers: Speaker[] = [];

  for (const channel of guild.channels.cache.values()) {
    if ((channel.type !== ChannelType.GuildVoice && channel.type !== ChannelType.GuildStageVoice) || channel.id === guild.afkChannelId) {
      continue;
    }

    const humans = [...channel.members.values()].filter((member) => !member.user.bot);

    if (humans.length < 2) {
      continue;
    }

    speakers.push(...humans.filter((member) => !member.voice.deaf).map((member) => ({ guildId: guild.id, memberId: member.id })));
  }

  return speakers;
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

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
    // Read from the cache first: a server with nobody talking costs no query.
    const occupied = [...client.guilds.cache.values()].map(speakersOf).filter((speakers) => speakers.length > 0);
    const eligible: Speaker[] = [];

    await forEachConcurrent(occupied, GUILD_JOB_CONCURRENCY, async (speakers) => {
      const guildId = speakers[0]!.guildId;

      try {
        if ((await progressService.settings(guildId)).enabled) {
          eligible.push(...speakers);
        }
      } catch (error) {
        logger.warn("Voice XP failed", { guildId, error: errorText(error) });
      }
    });

    await forEachConcurrent(eligible, GUILD_JOB_CONCURRENCY, async ({ guildId, memberId }) => {
      progressService.note(guildId, memberId, "voice_minutes");
      await progressService
        .autoXp(guildId, memberId, "voice")
        .catch((error: unknown) => logger.warn("Voice XP failed", { guildId, error: errorText(error) }));
    });
  };
}

import { Events } from "discord.js";

import { fireVoice } from "@/discord/automation/hooks.ts";
import { logVoice } from "@/discord/community/server-log.ts";
import { handleTempVoice } from "@/discord/community/temp-voice.ts";
import { logger } from "@/shared/logger.ts";
import { defineEvent } from "@/discord/events/types.ts";

export const voiceStateUpdate = defineEvent({
  name: Events.VoiceStateUpdate,
  async execute(context, oldState, newState) {
    const { voiceSessionTracker, voiceCoPresence } = context;

    // Le journal du serveur (s'il est ouvert) annonce connexions, déconnexions et changements de salon.
    void logVoice(context, oldState, newState);

    void fireVoice(context, oldState, newState).catch((error: unknown) =>
      logger.warn("Automation trigger failed", {
        guildId: newState.guild.id,
        error: error instanceof Error ? error.message : String(error),
      }),
    );

    const member = newState.member ?? oldState.member;

    if (!member || member.user.bot) {
      return;
    }

    const at = new Date();
    const guildId = newState.guild.id;

    if (newState.channelId && !oldState.channelId) {
      voiceSessionTracker.join(guildId, member.id, newState.channelId, at);
      voiceCoPresence.join(guildId, member.id, newState.channelId, at);
    } else if (newState.channelId && oldState.channelId !== newState.channelId) {
      voiceSessionTracker.move(guildId, member.id, newState.channelId, at);
      voiceCoPresence.move(guildId, member.id, newState.channelId, at);
    } else if (!newState.channelId && oldState.channelId) {
      voiceSessionTracker.leave(guildId, member.id, at);
      voiceCoPresence.leave(guildId, member.id, at);
    }

    // Vocaux temporaires : une erreur ici ne doit jamais gêner le suivi vocal ci-dessus.
    await handleTempVoice(context, oldState, newState).catch((error: unknown) =>
      logger.warn("Temporary voice handling failed", { guildId, error: error instanceof Error ? error.message : String(error) }),
    );
  },
});

import { Events } from "discord.js";

import { fireMemberBan } from "@/discord/automation/hooks.ts";
import { defineEvent } from "@/discord/events/types.ts";
import { logger } from "@/shared/logger.ts";

/** Laisse au bot le temps d'enregistrer ses propres sanctions avant de noter celles faites dans Discord. */
export const timing = { settleMs: 2_500 };

/** Un bannissement fait dans Discord (hors du bot) : le panneau doit le voir et pouvoir le lever. */
export const guildBanAdd = defineEvent({
  name: Events.GuildBanAdd,
  async execute(context, ban) {
    const { sanctionService, verificationService } = context;

    void fireMemberBan(context, ban).catch((error: unknown) => {
      logger.warn("Automation trigger failed", { guildId: ban.guild.id, error: error instanceof Error ? error.message : String(error) });
    });

    // Un bannissement est un fait prouvé pour le score de risque ; le plafond par serveur limite le poids d'un seul serveur.
    void verificationService.report(ban.guild.id, ban.user.id, "ban").catch((error: unknown) => {
      logger.warn("Could not record a ban fact", { guildId: ban.guild.id, error: error instanceof Error ? error.message : String(error) });
    });

    const seenAt = new Date();
    await new Promise((resolve) => setTimeout(resolve, timing.settleMs));

    try {
      // Banned by an attack the anti-nuke stopped: nothing to hold against this member.
      if (await context.antiNuke.isVictim(ban.guild.id, ban.user.id)) {
        await verificationService.retract(ban.guild.id, ban.user.id, "ban", new Date(Date.now() - 60_000));
        return;
      }

      await sanctionService.recordUnknownIfAbsent("ban", ban.guild.id, ban.user.id, ban.reason?.trim() || "—", null, seenAt);
    } catch (error) {
      logger.warn("Failed to record a ban made in Discord", {
        guildId: ban.guild.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
});

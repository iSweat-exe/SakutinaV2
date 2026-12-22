import { Events } from "discord.js";

import { logMemberLeave } from "@/discord/community/server-log.ts";
import { logger } from "@/shared/logger.ts";
import { fireMemberLeave } from "@/discord/automation/hooks.ts";
import { farewellMember } from "@/discord/tools/onboarding.ts";
import { defineEvent } from "@/discord/events/types.ts";

export const guildMemberRemove = defineEvent({
  name: Events.GuildMemberRemove,
  async execute(context, member) {
    const { activityTracker, memberService, guildSync, inviteService, phaethonTracker } = context;

    void logMemberLeave(context, member);

    // Un gestionnaire qui part perd l'accès au panneau.
    guildSync.schedule(member.guild);

    // Discord drops the roles of whoever leaves: their planned ends go with them (bots included).
    void context.roleGrantService.memberLeft(member.guild.id, member.id).catch((error: unknown) => {
      logger.warn("Failed to drop the temporary roles", {
        guildId: member.guild.id,
        error: error instanceof Error ? error.message : String(error),
      });
    });

    // Une fiche partielle n'a pas toujours son utilisateur : on ne peut alors pas exclure les bots.
    if (member.user?.bot) {
      return;
    }

    void fireMemberLeave(context, member).catch((error: unknown) => {
      logger.warn("Automation trigger failed", { guildId: member.guild.id, error: error instanceof Error ? error.message : String(error) });
    });

    void farewellMember(context, member).catch((error: unknown) => {
      logger.warn("Farewell failed", { guildId: member.guild.id, error: error instanceof Error ? error.message : String(error) });
    });

    const at = new Date();
    activityTracker.recordLeave(member.guild.id, member.id, at);
    phaethonTracker.recordIdentity({
      id: crypto.randomUUID(),
      guildId: member.guild.id,
      memberId: member.id,
      kind: "leave",
      oldValue: null,
      newValue: null,
      at,
    });
    await inviteService.recordLeave(member.guild.id, member.id, at).catch((error: unknown) => {
      logger.warn("Failed to record the invite departure", {
        guildId: member.guild.id,
        error: error instanceof Error ? error.message : String(error),
      });
    });

    try {
      await memberService.markLeft(member.guild.id, member.id, at);
    } catch (error) {
      logger.error("Failed to record member departure", {
        memberId: member.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  },
});

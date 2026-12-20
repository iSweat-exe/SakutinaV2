import { Events } from "discord.js";

import { logMemberJoin } from "@/discord/community/server-log.ts";
import { logger } from "@/shared/logger.ts";
import type { AuditEvent, AuditLog } from "@/domain/audit/audit-event.ts";
import { defineEvent } from "@/discord/events/types.ts";
import { fireMemberJoin } from "@/discord/automation/hooks.ts";
import { welcomeMember } from "@/discord/tools/onboarding.ts";
import { captureAvatar } from "@/discord/members/avatar-capture.ts";
import { AVATAR_THUMBNAIL_SIZE } from "@/domain/phaethon/phaethon-rules.ts";
import { identityOf } from "@/discord/members/identity.ts";

async function appendAuditEvent(auditLog: AuditLog, event: AuditEvent): Promise<void> {
  try {
    await auditLog.append(event);
  } catch (error) {
    logger.error("Failed to append audit event", {
      action: event.action,
      error: error instanceof Error ? error.message : String(error),
    });
  }
}

export const guildMemberAdd = defineEvent({
  name: Events.GuildMemberAdd,
  async execute(context, member) {
    const {
      activityTracker,
      auditLog,
      inviteTracker,
      inviteService,
      guildSync,
      memberService,
      phaethonService,
      phaethonTracker,
      alerts,
      economyService,
      guildService,
      raidGuard,
    } = context;

    // Le journal du serveur (s'il est ouvert) : sans attendre, l'anti-raid ne perd pas une seconde.
    void logMemberJoin(context, member);

    if (member.user.bot) {
      return;
    }

    // La fiche du serveur (dont le nombre de membres sans les bots, qui règle les quêtes de la communauté) suit les arrivées.
    guildSync.schedule(member.guild);

    const occurredAt = new Date();
    // L'anti-raid d'abord : pendant un raid, chaque seconde compte.
    const removed = await raidGuard.onJoin(member);
    activityTracker.recordJoin(member.guild.id, member.id, occurredAt);
    await memberService.markJoined(member.guild.id, member.id, occurredAt).catch((error: unknown) => {
      logger.error("Failed to record member arrival", {
        memberId: member.id,
        error: error instanceof Error ? error.message : String(error),
      });
    });
    await memberService.setIdentity(member.guild.id, member.id, identityOf(member)).catch(() => undefined);

    // Phaéthon : l'arrivée est datée, et la photo actuelle est conservée comme point de départ de l'historique.
    phaethonTracker.recordIdentity({
      id: crypto.randomUUID(),
      guildId: member.guild.id,
      memberId: member.id,
      kind: "join",
      oldValue: null,
      newValue: null,
      at: occurredAt,
    });
    void captureAvatar(
      phaethonService,
      [member.guild.id],
      member.id,
      member.user.avatar,
      member.user.avatarURL({ extension: "webp", size: AVATAR_THUMBNAIL_SIZE }),
    );

    // Dotation d'arrivée versée à la réserve, puis solde de départ payé par elle : une seule fois par membre.
    // Un compte expulsé ou banni par l'anti-raid n'en reçoit pas.
    if (!removed) {
      try {
        const { startingBalance } = await guildService.settings(member.guild.id);
        await economyService.welcome(member.guild.id, member.id, startingBalance);
      } catch (error) {
        logger.warn("Failed to grant the starting balance", {
          memberId: member.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    // Accueil (rôles, message, message privé) : jamais pour un compte que l'anti-raid vient d'écarter.
    if (!removed) {
      await welcomeMember(context, member).catch((error: unknown) => {
        logger.warn("Welcome failed", { guildId: member.guild.id, error: error instanceof Error ? error.message : String(error) });
      });
    }

    // Automatisations du serveur (déclencheur « un membre arrive ») : jamais pour un compte que l'anti-raid vient d'écarter.
    if (!removed) {
      await fireMemberJoin(context, member).catch((error: unknown) => {
        logger.warn("Automations failed on join", {
          guildId: member.guild.id,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }

    await appendAuditEvent(auditLog, {
      id: crypto.randomUUID(),
      action: "member.joined",
      guildId: member.guild.id,
      occurredAt,
      actorId: null,
      targetId: member.id,
      metadata: {},
    });

    // Phaéthon : un compte très récent qui arrive mérite un coup d'œil.
    try {
      const alert = await phaethonService.checkNewcomer(member.guild.id, member.id, member.user.createdAt);

      if (alert) {
        await alerts(member.guild.id, [alert]);
      }
    } catch (error) {
      logger.warn("Failed to evaluate newcomer alert", {
        memberId: member.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    let attribution: Awaited<ReturnType<typeof inviteTracker.attributeJoin>> = null;

    try {
      attribution = await inviteTracker.attributeJoin(member.guild);
    } catch (error) {
      logger.warn("Failed to attribute member invite", {
        guildId: member.guild.id,
        memberId: member.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }

    // Le compteur d'invitations : l'arrivée est notée même sans inviteur connu, pour que le départ la retrouve.
    const inviterId = attribution?.inviterId && attribution.inviterId !== member.id ? attribution.inviterId : null;
    await inviteService.recordJoin(member.guild.id, member.id, inviterId, attribution?.code ?? null, occurredAt).catch((error: unknown) => {
      logger.warn("Failed to record the invite counter", {
        guildId: member.guild.id,
        error: error instanceof Error ? error.message : String(error),
      });
    });

    if (!attribution) {
      return;
    }

    activityTracker.recordInviteAttribution(member.guild.id, member.id, occurredAt);
    await appendAuditEvent(auditLog, {
      id: crypto.randomUUID(),
      action: "invite.attributed",
      guildId: member.guild.id,
      occurredAt,
      actorId: attribution.inviterId,
      targetId: member.id,
      metadata: { inviteCode: attribution.code },
    });
  },
});

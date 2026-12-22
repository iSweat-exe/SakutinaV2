import { Events } from "discord.js";

import type { HandlerContext } from "@/discord/handler-context.ts";
import { defineEvent } from "@/discord/events/types.ts";
import { fireRolesAdded } from "@/discord/automation/hooks.ts";
import { logMemberRoles } from "@/discord/community/server-log.ts";
import { logger } from "@/shared/logger.ts";
import { captureAvatar } from "@/discord/members/avatar-capture.ts";
import { AVATAR_THUMBNAIL_SIZE } from "@/domain/phaethon/phaethon-rules.ts";
import { identityOf } from "@/discord/members/identity.ts";
import type { IdentityKind } from "@/domain/phaethon/phaethon-types.ts";

/** Un mute vient d'être posé ou levé : laisse au bot le temps de noter ses propres sanctions, puis aligne la base. */
async function syncMute(
  sanctions: HandlerContext["sanctionService"],
  guildId: string,
  memberId: string,
  until: number | null,
): Promise<void> {
  try {
    if (until === null || until <= Date.now()) {
      await sanctions.clear("mute", guildId, memberId, null);
      return;
    }

    const seenAt = new Date();
    await new Promise((resolve) => setTimeout(resolve, 2_500));
    await sanctions.recordUnknownIfAbsent("mute", guildId, memberId, "—", new Date(until), seenAt);
  } catch (error) {
    logger.warn("Failed to sync a timeout", { guildId, error: error instanceof Error ? error.message : String(error) });
  }
}

const iso = (timestamp: number | null | undefined): string | null => (timestamp ? new Date(timestamp).toISOString() : null);

/** Pseudo, avatar du serveur, rôles, boost et timeout : chaque changement est daté. */
export const guildMemberUpdate = defineEvent({
  name: Events.GuildMemberUpdate,
  execute(context: HandlerContext, oldMember, newMember) {
    const { phaethonTracker, phaethonService, guildSync, memberService, sanctionService } = context;

    // Des rôles qui changent peuvent donner ou retirer l'accès au panneau.
    if (oldMember.partial || !oldMember.roles.cache.equals(newMember.roles.cache)) {
      guildSync.schedule(newMember.guild);
    }

    // Rôles donnés ou retirés : le journal du serveur (s'il est ouvert) les annonce.
    if (!oldMember.partial && !oldMember.roles.cache.equals(newMember.roles.cache)) {
      void logMemberRoles(context, oldMember, newMember);
    }

    // A role taken away by hand also cancels its planned end (bots included: they can be given temporary roles).
    if (!oldMember.partial) {
      const removedIds = [...oldMember.roles.cache.keys()].filter((id) => !newMember.roles.cache.has(id));

      if (removedIds.length > 0) {
        void context.roleGrantService.rolesRemoved(newMember.guild.id, newMember.id, removedIds).catch((error: unknown) => {
          logger.warn("Failed to drop the temporary roles", {
            guildId: newMember.guild.id,
            error: error instanceof Error ? error.message : String(error),
          });
        });
      }
    }

    // Une ancienne fiche partielle ne dit rien de l'état d'avant : on ne devine pas.
    if (newMember.user.bot || oldMember.partial) {
      return;
    }

    // Mute levé ou posé dans Discord : le panneau reste juste.
    const until = newMember.communicationDisabledUntilTimestamp;

    if (oldMember.communicationDisabledUntilTimestamp !== until) {
      void syncMute(sanctionService, newMember.guild.id, newMember.id, until);
    }

    const rolesChanged = !oldMember.roles.cache.equals(newMember.roles.cache);

    if (oldMember.nickname !== newMember.nickname || oldMember.avatar !== newMember.avatar || rolesChanged) {
      void memberService.setIdentity(newMember.guild.id, newMember.id, identityOf(newMember)).catch(() => undefined);
    }

    const at = new Date();
    const emit = (kind: IdentityKind, oldValue: string | null, newValue: string | null) =>
      phaethonTracker.recordIdentity({
        id: crypto.randomUUID(),
        guildId: newMember.guild.id,
        memberId: newMember.id,
        kind,
        oldValue,
        newValue,
        at,
      });

    if (oldMember.nickname !== newMember.nickname) {
      emit("nickname", oldMember.nickname, newMember.nickname);
    }

    if (oldMember.avatar !== newMember.avatar) {
      emit("avatar", oldMember.avatar, newMember.avatar);
      void captureAvatar(
        phaethonService,
        [newMember.guild.id],
        newMember.id,
        newMember.avatar,
        newMember.avatarURL({ extension: "webp", size: AVATAR_THUMBNAIL_SIZE }),
      );
    }

    const added = newMember.roles.cache.filter((role) => !oldMember.roles.cache.has(role.id));
    const removed = oldMember.roles.cache.filter((role) => !newMember.roles.cache.has(role.id));

    // Roles given back by the anti-nuke are not a new assignment: no automation, no history entry.
    const restoring = context.antiNuke.restoring(newMember.guild.id);

    // Automatisations du serveur (déclencheur « un rôle est donné »).
    if (added.size > 0 && !restoring) {
      void fireRolesAdded(context, newMember, [...added.keys()]).catch((error: unknown) => {
        logger.warn("Automations failed on role added", {
          guildId: newMember.guild.id,
          error: error instanceof Error ? error.message : String(error),
        });
      });
    }

    if (!restoring && (added.size > 0 || removed.size > 0)) {
      emit("roles", null, [...added.map((role) => `+${role.id}`), ...removed.map((role) => `-${role.id}`)].join(","));
    }

    const boostBefore = iso(oldMember.premiumSinceTimestamp);
    const boostAfter = iso(newMember.premiumSinceTimestamp);

    if ((boostBefore === null) !== (boostAfter === null)) {
      emit("boost", boostBefore, boostAfter);
    }

    const timeoutBefore = iso(oldMember.communicationDisabledUntilTimestamp);
    const timeoutAfter = iso(newMember.communicationDisabledUntilTimestamp);

    if (timeoutBefore !== timeoutAfter && (timeoutBefore === null) !== (timeoutAfter === null)) {
      emit("timeout", timeoutBefore, timeoutAfter);
    }
  },
});

import { PermissionFlagsBits, type Client } from "discord.js";

import { neverHandedOut } from "@/discord/roles/role-safety.ts";
import { messages } from "@/discord/messages.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { post } from "@/discord/ui/replies.ts";
import { ageOn } from "@/domain/engagement/engagement-rules.ts";
import type { EngagementService } from "@/domain/engagement/engagement-service.ts";
import { logger } from "@/shared/logger.ts";

type Services = Pick<EngagementService, "dueBirthdays" | "settings" | "markCelebrated" | "expiredBirthdayRoles" | "clearBirthdayRole">;

const text = messages.engagement.birthday;

/**
 * Annonce les anniversaires du jour (UTC) dans le salon choisi par chaque serveur et donne le rôle d'anniversaire s'il y en
 * a un ; retire les rôles des jours passés. Chaque anniversaire n'est souhaité qu'une fois par jour : `markCelebrated`
 * s'écrit après l'envoi, un échec est retenté au passage suivant. Un serveur sans salon réglé est marqué sans rien envoyer.
 */
export function createBirthdayRunner(client: Client, service: Services, now: () => Date = () => new Date()): () => Promise<number> {
  return async () => {
    let celebrated = 0;
    const date = now();

    for (const birthday of await service.dueBirthdays()) {
      try {
        const guild = client.guilds.cache.get(birthday.guildId);

        // Le bot n'est plus sur ce serveur : marqué pour que la ligne ne revienne pas à chaque passage (l'appelant attend que le client soit prêt).
        if (!guild) {
          await service.markCelebrated(birthday.guildId, birthday.memberId, false);
          continue;
        }

        const settings = await service.settings(birthday.guildId);
        const member = await guild.members.fetch(birthday.memberId).catch(() => null);

        if (!settings.birthdayChannelId || !member) {
          await service.markCelebrated(birthday.guildId, birthday.memberId, false);
          continue;
        }

        const channel = guild.channels.cache.get(settings.birthdayChannelId);

        if (channel?.isSendable()) {
          await post(
            channel,
            createPanel({
              category: "community",
              title: text.announceTitle,
              description: text.announce(`<@${birthday.memberId}>`, ageOn(birthday.year, date)),
            }),
          );
        }

        let roleGiven = false;
        const me = guild.members.me;
        const role = settings.birthdayRoleId ? guild.roles.cache.get(settings.birthdayRoleId) : undefined;

        if (role && me?.permissions.has(PermissionFlagsBits.ManageRoles) && role.editable && !neverHandedOut(role)) {
          roleGiven = await member.roles.add(role, "Anniversaire").then(
            () => true,
            () => false,
          );
        }

        await service.markCelebrated(birthday.guildId, birthday.memberId, roleGiven);
        celebrated += 1;
      } catch (error) {
        logger.error("Birthday announcement failed", {
          guildId: birthday.guildId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    for (const expired of await service.expiredBirthdayRoles()) {
      try {
        const guild = client.guilds.cache.get(expired.guildId);
        const roleId = guild ? (await service.settings(expired.guildId)).birthdayRoleId : null;

        if (guild && roleId) {
          const member = await guild.members.fetch(expired.memberId).catch(() => null);

          await member?.roles.remove(roleId, "Fin de la journée d'anniversaire").catch(() => undefined);
        }

        await service.clearBirthdayRole(expired.guildId, expired.memberId);
      } catch (error) {
        logger.error("Birthday role removal failed", {
          guildId: expired.guildId,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    return celebrated;
  };
}

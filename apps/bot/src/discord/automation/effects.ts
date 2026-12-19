import type { Client, Guild, GuildMember } from "discord.js";

import { createPanel } from "@/discord/ui/panels.ts";
import { post } from "@/discord/ui/replies.ts";
import type { AuditLog } from "@/domain/audit/audit-event.ts";
import type { OriginTracker } from "@/domain/automation/automation-guards.ts";
import type { EffectRunner } from "@/domain/automation/automation-service.ts";
import { renderText } from "@/domain/automation/automation-text.ts";
import { EVENT_CHANNEL } from "@/domain/automation/automation-types.ts";

async function memberOf(guild: Guild, id: string | null): Promise<GuildMember | null> {
  if (id === null) {
    return null;
  }

  return guild.members.cache.get(id) ?? (await guild.members.fetch(id).catch(() => null));
}

/**
 * Les actions d'une automatisation, dans Discord. Rien ici ne touche à l'économie ni ne sanctionne : un message, un rôle donné ou
 * retiré, une ligne de journal. Une action impossible (salon ou rôle disparu, rôle trop haut pour le bot) est simplement ignorée :
 * le panneau ne peut valider que ce que le bot voyait à l'enregistrement.
 */
export function createEffectRunner(client: Client, auditLog: AuditLog, origins: OriginTracker): EffectRunner {
  return async (automation, effect, event) => {
    const guild = client.guilds.cache.get(event.guildId);

    if (!guild) {
      return;
    }

    switch (effect.action) {
      case "send_message": {
        const channelId = effect.channelId === EVENT_CHANNEL ? event.channelId : effect.channelId;
        const channel = channelId ? guild.channels.cache.get(channelId) : undefined;

        if (!channel?.isSendable()) {
          return;
        }

        // The member is only looked up when the text asks for the name: a message to a channel needs no REST call otherwise.
        const member = effect.text.includes("{name}") ? await memberOf(guild, event.memberId) : null;
        const keyword = event.fields.keyword;

        await post(
          channel,
          createPanel({
            category: "community",
            description: renderText(effect.text, {
              user: event.memberId ? `<@${event.memberId}>` : "",
              name: member?.displayName ?? "",
              server: guild.name,
              count: String(guild.memberCount),
              channel: event.channelId ? `<#${event.channelId}>` : "",
              keyword: typeof keyword === "string" ? keyword : "",
            }),
          }),
        );

        return;
      }
      case "add_role":
      case "remove_role": {
        const role = guild.roles.cache.get(effect.roleId);
        const member = await memberOf(guild, event.memberId);

        if (!role || role.managed || !role.editable || !member) {
          return;
        }

        const reason = `Automatisation : ${automation.name}`.slice(0, 200);

        if (effect.action === "add_role") {
          if (!member.roles.cache.has(role.id)) {
            // Marked before the call: Discord reports the change back at once, and that event must not start a loop.
            origins.mark(guild.id, member.id, role.id, event.depth + 1, Date.now());
            await member.roles.add(role, reason);
          }
        } else if (member.roles.cache.has(role.id)) {
          await member.roles.remove(role, reason);
        }

        return;
      }
      case "log":
        await auditLog.append({
          id: crypto.randomUUID(),
          action: "automation.log",
          guildId: event.guildId,
          occurredAt: new Date(),
          actorId: null,
          targetId: event.memberId,
          metadata: { automation: automation.name, text: effect.text },
        });
    }
  };
}

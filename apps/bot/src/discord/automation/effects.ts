import type { Client, Guild, GuildMember, Message, SendableChannels } from "discord.js";

import { neverHandedOut } from "@/discord/roles/role-safety.ts";
import { READABLE_DEFAULTS, resolveVariables, type VariableServices } from "@/discord/automation/variables.ts";
import { createPanel, clamp } from "@/discord/ui/panels.ts";
import { post, postViaWebhook } from "@/discord/ui/replies.ts";
import type { AuditLog } from "@/domain/audit/audit-event.ts";
import type { OriginTracker } from "@/domain/automation/automation-guards.ts";
import type { EffectRunner } from "@/domain/automation/automation-service.ts";
import { EMBED_DM, EVENT_CHANNEL, type Action, type EventContext } from "@/domain/automation/automation-types.ts";
import { renderTemplate } from "@/domain/text/variables.ts";
import { logger } from "@/shared/logger.ts";

const WEBHOOK_NAME = "Sakutina automations";
/** Discord allows two renames per channel every ten minutes: a channel is renamed at most once in five. */
const RENAME_SPACING_MS = 5 * 60_000;
const HOUR_MS = 3_600_000;

async function memberOf(guild: Guild, id: string | null): Promise<GuildMember | null> {
  if (id === null) {
    return null;
  }

  return guild.members.cache.get(id) ?? (await guild.members.fetch(id).catch(() => null));
}

/** The texts of an action that accept variables. */
function templatesOf(effect: Action): readonly string[] {
  switch (effect.action) {
    case "send_message":
    case "send_dm":
    case "webhook_post":
      return [effect.text, ...(effect.action === "webhook_post" ? [effect.username] : [])];
    case "send_embed":
      return [effect.text, effect.title ?? "", effect.footer ?? ""];
    case "create_thread":
    case "rename_channel":
      return [effect.name];
    case "set_nickname":
      return [effect.nickname];
    case "give_coins":
      return [effect.reason];
    default:
      return [];
  }
}

function sendable(guild: Guild, id: string | null): SendableChannels | null {
  const channel = id ? guild.channels.cache.get(id) : undefined;

  return channel?.isSendable() ? channel : null;
}

/** The message that fired the automation (a keyword or a reaction), if it can still be read. */
async function messageOf(guild: Guild, event: EventContext): Promise<Message | null> {
  const id = event.fields.message_id;
  const channel = event.channelId ? guild.channels.cache.get(event.channelId) : undefined;

  if (typeof id !== "string" || !channel?.isTextBased() || !("messages" in channel)) {
    return null;
  }

  return channel.messages.fetch(id).catch(() => null);
}

/**
 * The actions of an automation, in Discord. None sanctions anyone. Money moves only through `give_coins`, which pays out of the
 * server's reserve inside the daily reward budget (`ProgressService.payCoins`), once per member, automation and hour. An action that
 * cannot be done (a channel or role that is gone, closed direct messages, a role above the bot) is skipped and logged: the panel can
 * only validate what the bot saw when the automation was saved.
 */
export function createEffectRunner(client: Client, auditLog: AuditLog, origins: OriginTracker, services: VariableServices): EffectRunner {
  const renamed = new Map<string, number>();

  return async (automation, effect, event) => {
    const guild = client.guilds.cache.get(event.guildId);

    if (!guild) {
      return;
    }

    const templates = templatesOf(effect);
    const values = templates.length > 0 ? await resolveVariables(services, guild, event, templates) : {};
    const render = (template: string) => renderTemplate(template, values, Math.random, READABLE_DEFAULTS);
    const eventChannel = (id: string) => (id === EVENT_CHANNEL ? event.channelId : id);

    switch (effect.action) {
      case "send_message": {
        const channel = sendable(guild, eventChannel(effect.channelId));

        if (channel) {
          await post(channel, createPanel({ category: "community", description: clamp(render(effect.text), 3_500) }));
        }

        return;
      }
      case "send_embed": {
        const member = effect.channelId === EMBED_DM || effect.thumbnail === "avatar" ? await memberOf(guild, event.memberId) : null;
        const thumbnail =
          effect.thumbnail === "avatar"
            ? member?.displayAvatarURL({ size: 256 })
            : effect.thumbnail === "server_icon"
              ? (guild.iconURL({ size: 256 }) ?? undefined)
              : undefined;
        const panel = createPanel({
          category: effect.category,
          ...(effect.tone ? { tone: effect.tone } : {}),
          ...(effect.title ? { title: clamp(render(effect.title), 200) } : {}),
          description: clamp(render(effect.text), 3_500),
          ...(effect.footer ? { footer: clamp(render(effect.footer), 100) } : {}),
          ...(thumbnail ? { thumbnail } : {}),
        });

        if (effect.channelId === EMBED_DM) {
          if (member) {
            await post(await member.createDM(), panel);
          }

          return;
        }

        const channel = sendable(guild, eventChannel(effect.channelId));

        if (channel) {
          await post(channel, panel);
        }

        return;
      }
      case "send_dm": {
        const member = await memberOf(guild, event.memberId);

        if (member) {
          await post(await member.createDM(), createPanel({ category: "community", description: clamp(render(effect.text), 3_500) }));
        }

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
          if (!member.roles.cache.has(role.id) && !neverHandedOut(role)) {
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

        return;
      case "add_reaction":
        await (await messageOf(guild, event))?.react(effect.emoji);

        return;
      case "pin_message": {
        const message = await messageOf(guild, event);

        if (message?.pinnable) {
          await message.pin(`Automatisation : ${automation.name}`.slice(0, 200));
        }

        return;
      }
      case "create_thread": {
        const message = await messageOf(guild, event);

        if (message && !message.hasThread) {
          await message.startThread({
            name: clamp(render(effect.name), 100) || "Discussion",
            reason: `Automatisation : ${automation.name}`.slice(0, 200),
          });
        }

        return;
      }
      case "rename_channel": {
        const channel = guild.channels.cache.get(effect.channelId);
        const now = Date.now();

        for (const [id, at] of renamed) {
          if (now - at > RENAME_SPACING_MS) {
            renamed.delete(id);
          }
        }

        if (!channel || !("setName" in channel) || renamed.has(channel.id)) {
          return;
        }

        renamed.set(channel.id, now);
        await channel.setName(clamp(render(effect.name), 100), `Automatisation : ${automation.name}`.slice(0, 200));

        return;
      }
      case "webhook_post": {
        const channel = guild.channels.cache.get(eventChannel(effect.channelId) ?? "");

        if (!channel || !("fetchWebhooks" in channel) || !channel.isTextBased() || channel.isThread()) {
          return;
        }

        const hooks = await channel.fetchWebhooks();
        const hook =
          hooks.find((candidate) => candidate.owner?.id === client.user?.id && candidate.name === WEBHOOK_NAME) ??
          (await channel.createWebhook({ name: WEBHOOK_NAME, reason: `Automatisation : ${automation.name}`.slice(0, 200) }));

        await postViaWebhook(hook, render(effect.username), render(effect.text));

        return;
      }
      case "set_nickname": {
        const member = await memberOf(guild, event.memberId);

        if (member?.manageable) {
          await member.setNickname(clamp(render(effect.nickname), 32), `Automatisation : ${automation.name}`.slice(0, 200));
        }

        return;
      }
      case "give_coins": {
        if (event.memberId === null) {
          return;
        }

        const key = `automation:${automation.id}:${event.memberId}:${Math.floor(Date.now() / HOUR_MS)}`;
        const paid = await services.progressService.payCoins(guild.id, event.memberId, effect.amount, `automation:${automation.id}`, key);

        if (paid <= 0) {
          logger.info("Automation reward not paid (reserve or daily budget exhausted, or already paid this hour)", {
            guildId: guild.id,
            automation: automation.id,
          });

          return;
        }

        await auditLog.append({
          id: crypto.randomUUID(),
          action: "automation.reward",
          guildId: guild.id,
          occurredAt: new Date(),
          actorId: null,
          targetId: event.memberId,
          metadata: { automation: automation.name, amount: paid, reason: render(effect.reason) },
        });
      }
    }
  };
}

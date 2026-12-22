import type { GuildMember, PartialGuildMember } from "discord.js";

import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { roleRefusal } from "@/discord/roles/role-safety.ts";
import { createPanel } from "@/discord/ui/panels.ts";
import { post, sendDirect } from "@/discord/ui/replies.ts";
import { renderTemplate } from "@/domain/tools/tools-rules.ts";
import { logger } from "@/shared/logger.ts";

const text = messages.onboarding;

const warn = (what: string, guildId: string) => (error: unknown) =>
  logger.warn(what, { guildId, error: error instanceof Error ? error.message : String(error) });

/**
 * Accueille un nouveau membre selon les réglages du serveur : rôles automatiques, message dans le salon choisi et message
 * privé. Chaque étape est indépendante : un message privé fermé ne retient pas les rôles.
 */
export async function welcomeMember(context: HandlerContext, member: GuildMember): Promise<void> {
  const settings = await context.toolsService.onboardingSettings(member.guild.id);
  const values = { user: `<@${member.id}>`, name: member.displayName, server: member.guild.name, count: member.guild.memberCount };

  await giveWelcomeRoles(member, settings.autoRoleIds);

  const channel = settings.welcomeChannelId ? member.guild.channels.cache.get(settings.welcomeChannelId) : undefined;

  if (settings.welcomeEnabled && channel?.isSendable()) {
    await post(
      channel,
      createPanel({
        category: "community",
        title: text.welcomeTitle,
        description: renderTemplate(settings.welcomeMessage, values),
        thumbnail: member.displayAvatarURL(),
      }),
    ).catch(warn("Could not post the welcome message", member.guild.id));
  }

  if (settings.dmEnabled) {
    await sendDirect(
      member,
      createPanel({
        category: "community",
        title: member.guild.name,
        description: renderTemplate(settings.dmMessage, { ...values, user: member.displayName }),
      }),
    ).catch(() => undefined);
  }
}

/**
 * Only the roles the bot can still hand out: one role moved above the bot (or given sensitive permissions since it was
 * chosen) must not keep the others from the newcomer. A refused batch is retried role by role for the same reason.
 */
async function giveWelcomeRoles(member: GuildMember, roleIds: readonly string[]): Promise<void> {
  const roles = roleIds.filter((id) => {
    const role = member.guild.roles.cache.get(id);

    return role !== undefined && roleRefusal(role) === null;
  });
  const onError = warn("Could not give the welcome roles", member.guild.id);

  if (roles.length === 0) {
    return;
  }

  await member.roles.add(roles, "Rôles d'accueil").catch(async () => {
    for (const role of roles) {
      await member.roles.add(role, "Rôles d'accueil").catch(onError);
    }
  });
}

/** Message de départ dans le salon choisi. */
export async function farewellMember(context: HandlerContext, member: GuildMember | PartialGuildMember): Promise<void> {
  const settings = await context.toolsService.onboardingSettings(member.guild.id);
  const channel = settings.farewellChannelId ? member.guild.channels.cache.get(settings.farewellChannelId) : undefined;

  if (!settings.farewellEnabled || !channel?.isSendable()) {
    return;
  }

  const name = member.displayName ?? member.user?.username ?? "Un membre";

  await post(
    channel,
    createPanel({
      category: "community",
      title: text.farewellTitle,
      description: renderTemplate(settings.farewellMessage, {
        user: name,
        name,
        server: member.guild.name,
        count: member.guild.memberCount,
      }),
    }),
  ).catch(warn("Could not post the farewell message", member.guild.id));
}

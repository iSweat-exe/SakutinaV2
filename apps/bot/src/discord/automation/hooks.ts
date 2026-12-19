import type { GuildMember, Message, PartialGuildMember } from "discord.js";

import type { HandlerContext } from "@/discord/handler-context.ts";
import { AUTOMATION_LIMITS } from "@/domain/automation/automation-types.ts";

/** Au plus 50 rôles sont envoyés à une condition : un membre n'en porte pas davantage en pratique, et la liste reste bornée. */
const MAX_ROLES = 50;

/** Un membre arrive (jamais un bot, ni un compte que l'anti-raid vient d'écarter : l'appelant les filtre). */
export async function fireMemberJoin(context: HandlerContext, member: GuildMember): Promise<void> {
  await context.automationService.fire({
    guildId: member.guild.id,
    kind: "member_join",
    memberId: member.id,
    channelId: null,
    fields: {
      account_age_days: Math.max(0, Math.floor((Date.now() - member.user.createdTimestamp) / 86_400_000)),
      member_count: member.guild.memberCount,
    },
    depth: 0,
  });
}

/**
 * Un message arrive. Le texte ne sert qu'à chercher les mots-clés des automatisations du serveur : il n'est ni conservé ni
 * transmis plus loin, et rien n'est lu quand le serveur n'a aucune automatisation de ce type.
 */
export async function fireKeyword(context: HandlerContext, message: Message<true>): Promise<void> {
  const { automationService } = context;

  if (message.content === "" || !(await automationService.has(message.guildId, "message_keyword"))) {
    return;
  }

  await automationService.fire(
    {
      guildId: message.guildId,
      kind: "message_keyword",
      memberId: message.author.id,
      channelId: message.channelId,
      fields: {
        channel_id: message.channelId,
        message_length: message.content.length,
        mention_count: message.mentions.users.size,
        attachment_count: message.attachments.size,
        author_role_ids: [...(message.member?.roles.cache.keys() ?? [])].slice(0, MAX_ROLES),
      },
      depth: 0,
    },
    message.content,
  );
}

/**
 * Des rôles viennent d'être donnés. Un rôle que le bot a lui-même donné pour une automatisation porte la profondeur de la chaîne :
 * au-delà de `chainDepth`, l'enchaînement s'arrête (ni boucle, ni cascade sans fin).
 */
export async function fireRolesAdded(
  context: HandlerContext,
  member: GuildMember | PartialGuildMember,
  added: readonly string[],
): Promise<void> {
  const { automationService } = context;

  if (member.user.bot || added.length === 0 || !(await automationService.has(member.guild.id, "member_role_added"))) {
    return;
  }

  const roles = [...member.roles.cache.keys()].slice(0, MAX_ROLES);

  for (const roleId of added) {
    const depth = automationService.origins.take(member.guild.id, member.id, roleId, Date.now());

    if (depth > AUTOMATION_LIMITS.chainDepth) {
      continue;
    }

    await automationService.fire({
      guildId: member.guild.id,
      kind: "member_role_added",
      memberId: member.id,
      channelId: null,
      fields: { role_id: roleId, member_role_ids: roles },
      depth,
    });
  }
}

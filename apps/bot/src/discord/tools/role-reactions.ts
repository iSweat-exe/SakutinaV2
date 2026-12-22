import type { MessageReaction, PartialMessageReaction, PartialUser, User } from "discord.js";

import type { HandlerContext } from "@/discord/handler-context.ts";
import { pickReaders } from "@/discord/tools/role-menu-pick.ts";

/**
 * A reaction added to or taken from a reaction menu. A reaction that changes nothing it should (an emoji of no role, a
 * refused pick, a « remove only » menu) is taken back, which needs « Manage Messages » and is otherwise ignored.
 */
export async function handleRoleReaction(
  { toolsService, roleMenuService }: HandlerContext,
  reaction: MessageReaction | PartialMessageReaction,
  user: User | PartialUser,
  action: "react" | "unreact",
): Promise<void> {
  const guildId = reaction.message.guildId;

  if (!guildId || user.id === reaction.client.user?.id) {
    return;
  }

  const menu = await toolsService.reactionMenu(guildId, reaction.message.id);

  if (!menu) {
    return;
  }

  const guild = reaction.client.guilds.cache.get(guildId);
  const member = guild ? await guild.members.fetch(user.id).catch(() => null) : null;

  if (!guild || !member || member.user.bot) {
    return;
  }

  const takeBack = () => reaction.users.remove(user.id).catch(() => undefined);
  const item = reaction.emoji.id ? undefined : menu.items.find((entry) => entry.emoji === reaction.emoji.name);

  if (!item) {
    if (action === "react") {
      await takeBack();
    }

    return;
  }

  const result = await roleMenuService.pick({ menu, memberId: user.id, roleIds: [item.roleId], action, ...pickReaders(guild, user.id) });

  if (action !== "react" || !result) {
    return;
  }

  if (menu.mode === "remove" || result.refused.length > 0 || result.failed.includes(item.roleId)) {
    await takeBack();
    return;
  }

  // « One at a time » : the reaction of the role just replaced goes too.
  const replaced = menu.items.filter((entry) => result.removed.includes(entry.roleId));

  if (replaced.length > 0) {
    const message = reaction.message.partial ? await reaction.message.fetch().catch(() => null) : reaction.message;

    for (const entry of replaced) {
      await message?.reactions.cache
        .get(entry.emoji)
        ?.users.remove(user.id)
        .catch(() => undefined);
    }
  }
}

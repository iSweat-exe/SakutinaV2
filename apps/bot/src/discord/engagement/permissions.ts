import { PermissionFlagsBits, type Guild } from "discord.js";

/** Le bot peut-il voir `channelId` et y écrire ? Un salon introuvable compte pour non. */
export function botCanPost(guild: Guild | null, channelId: string): boolean {
  const me = guild?.members.me;
  const channel = guild?.channels.cache.get(channelId);

  if (!me || !channel) {
    return false;
  }

  const permissions = channel.permissionsFor(me);

  return permissions.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages]);
}

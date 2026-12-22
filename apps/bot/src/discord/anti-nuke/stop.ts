import type { Guild, GuildMember } from "discord.js";

import { isDangerous } from "@/domain/anti-nuke/anti-nuke-rules.ts";
import type { ResponseMode, StopOutcome } from "@/domain/anti-nuke/anti-nuke-types.ts";
import { logger } from "@/shared/logger.ts";

export type Stopped = Readonly<{ outcome: StopOutcome; bot: boolean; name: string | null }>;

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Coupe les moyens d'agir d'un auteur : retire ses rôles ou le bannit. Le rôle propre d'un bot ne se retire pas : ses
 * permissions sont vidées, sinon le bot est expulsé. `failed` quand la hiérarchie de Discord ne le permet pas.
 */
export async function stopActor(guild: Guild, actorId: string, mode: ResponseMode, reason: string): Promise<Stopped> {
  const member = await guild.members.fetch(actorId).catch(() => null);
  const user = member?.user ?? (await guild.client.users.fetch(actorId).catch(() => null));
  const facts = { bot: user?.bot ?? false, name: member?.displayName ?? user?.username ?? null };

  try {
    return { ...facts, outcome: await act(guild, actorId, member, mode, facts.bot, reason) };
  } catch (error) {
    logger.warn("Anti-nuke could not stop an actor", { guildId: guild.id, error: errorText(error) });
    return { ...facts, outcome: "failed" };
  }
}

async function act(
  guild: Guild,
  actorId: string,
  member: GuildMember | null,
  mode: ResponseMode,
  bot: boolean,
  reason: string,
): Promise<StopOutcome> {
  if (mode === "ban") {
    if (member && !member.bannable) {
      return "failed";
    }

    await guild.members.ban(actorId, { reason });
    return "banned";
  }

  if (!member) {
    return "gone";
  }

  const me = guild.members.me ?? (await guild.members.fetchMe());

  if (me.roles.highest.position <= member.roles.highest.position) {
    return "failed";
  }

  const held = [...member.roles.cache.values()].filter((role) => role.id !== guild.id);
  const removable = held.filter((role) => !role.managed);
  // Roles of an integration cannot be taken back from their member.
  const stuck = held.filter((role) => role.managed && isDangerous(role.permissions.bitfield));

  if (removable.length > 0) {
    await member.roles.remove(removable, reason);
  }

  if (stuck.length === 0) {
    return "roles_removed";
  }

  if (!bot) {
    return "failed";
  }

  if (stuck.every((role) => role.tags?.botId === actorId && role.editable)) {
    for (const role of stuck) {
      await role.setPermissions(0n, reason);
    }

    return "neutralised";
  }

  if (!member.kickable) {
    return "failed";
  }

  await member.kick(reason);
  return "kicked";
}

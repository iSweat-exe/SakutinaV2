import { OverwriteType, type Guild, type GuildBasedChannel, type NonThreadGuildBasedChannel } from "discord.js";

import { isDangerous, MAX_HOLDERS } from "@/domain/anti-nuke/anti-nuke-rules.ts";
import { snapshotHash } from "@/domain/anti-nuke/snapshot-hash.ts";
import type {
  Snapshot,
  SnapshotChannel,
  SnapshotData,
  SnapshotHolder,
  SnapshotMemberOverwrite,
  SnapshotRole,
  StaffMember,
} from "@/domain/anti-nuke/anti-nuke-types.ts";

/** Au plus ce nombre de bots et de responsables proposés pour la liste de confiance. */
const MAX_STAFF = 200;

export type FetchIcon = (url: string) => Promise<Uint8Array | null>;

export type Capture = Readonly<{
  data: SnapshotData;
  holders: readonly SnapshotHolder[];
  memberOverwrites: readonly SnapshotMemberOverwrite[];
  staff: readonly StaffMember[];
  hash: string;
}>;

const isPlainChannel = (channel: GuildBasedChannel): channel is NonThreadGuildBasedChannel => "permissionOverwrites" in channel;

const optional = <Value>(channel: object, key: string, fallback: Value): Value =>
  ((channel as Record<string, unknown>)[key] as Value | undefined) ?? fallback;

/** Photographie la structure d'un serveur : jamais le moindre message. */
export async function captureGuild(guild: Guild, previous: Snapshot | null, fetchIcon: FetchIcon): Promise<Capture> {
  // The member cache may be partial: without it, roles would be photographed with missing holders.
  if (guild.members.cache.size < guild.memberCount) {
    // No catch: a picture with missing holders would push the complete ones out of the history.
    await guild.members.fetch();
  }

  const roles: SnapshotRole[] = [...guild.roles.cache.values()]
    .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id))
    .map((role) => ({
      id: role.id,
      name: role.name,
      color: role.color,
      permissions: role.permissions.bitfield.toString(),
      position: role.position,
      hoist: role.hoist,
      mentionable: role.mentionable,
      managed: role.managed,
    }));

  const channels: SnapshotChannel[] = [];
  const memberOverwrites: SnapshotMemberOverwrite[] = [];

  for (const channel of [...guild.channels.cache.values()].filter(isPlainChannel).sort((a, b) => a.id.localeCompare(b.id))) {
    const overwrites = [...channel.permissionOverwrites.cache.values()].sort((a, b) => a.id.localeCompare(b.id));

    for (const overwrite of overwrites.filter((item) => item.type === OverwriteType.Member)) {
      memberOverwrites.push({
        channelId: channel.id,
        memberId: overwrite.id,
        allow: overwrite.allow.bitfield.toString(),
        deny: overwrite.deny.bitfield.toString(),
      });
    }

    channels.push({
      id: channel.id,
      name: channel.name,
      type: channel.type,
      parentId: channel.parentId,
      position: channel.rawPosition,
      topic: optional<string | null>(channel, "topic", null),
      nsfw: optional(channel, "nsfw", false),
      rateLimit: optional(channel, "rateLimitPerUser", 0),
      bitrate: optional<number | null>(channel, "bitrate", null),
      userLimit: optional<number | null>(channel, "userLimit", null),
      overwrites: overwrites
        .filter((item) => item.type === OverwriteType.Role)
        .map((item) => ({ id: item.id, allow: item.allow.bitfield.toString(), deny: item.deny.bitfield.toString() })),
    });
  }

  const holders: SnapshotHolder[] = [];
  const staff: StaffMember[] = [];

  for (const member of [...guild.members.cache.values()].sort((a, b) => a.id.localeCompare(b.id))) {
    if (staff.length < MAX_STAFF && (member.user.bot || isDangerous(member.permissions.bitfield)) && member.id !== guild.client.user.id) {
      staff.push({ memberId: member.id, name: member.displayName, bot: member.user.bot });
    }

    for (const role of member.roles.cache.values()) {
      if (role.id !== guild.id && !role.managed && holders.length < MAX_HOLDERS) {
        holders.push({ roleId: role.id, memberId: member.id });
      }
    }
  }

  let iconData = guild.icon !== null && previous?.data.server.iconHash === guild.icon ? previous.data.server.iconData : null;

  if (guild.icon !== null && iconData === null) {
    const url = guild.iconURL({ extension: guild.icon.startsWith("a_") ? "gif" : "png", size: 256 });
    const bytes = url ? await fetchIcon(url) : null;
    iconData = bytes ? Buffer.from(bytes).toString("base64") : null;
  }

  const data: SnapshotData = {
    server: { name: guild.name, iconHash: guild.icon, iconData, verificationLevel: guild.verificationLevel },
    roles,
    channels,
  };
  return { data, holders, memberOverwrites, staff, hash: snapshotHash([data, holders, memberOverwrites]) };
}

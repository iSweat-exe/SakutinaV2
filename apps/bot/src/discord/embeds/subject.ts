import type { GuildMember } from "discord.js";

/** What a render knows about the member and the server before any service is asked; plain data so resolvers are testable. */
export type EmbedSubject = Readonly<{
  guildId: string;
  memberId: string;
  username: string;
  displayName: string;
  avatarUrl: string;
  /** Discord only sends banners on a full user fetch, so it is fetched only when a design uses it. */
  bannerUrl: () => Promise<string | null>;
  topRole: string | null;
  accountCreatedAt: Date;
  joinedAt: Date | null;
  serverName: string;
  serverIconUrl: string | null;
  memberCount: number;
  /** Global display name of another user (a partner), or `null` when Discord does not know them. */
  nameOf: (userId: string) => Promise<string | null>;
}>;

export function subjectOf(member: GuildMember): EmbedSubject {
  const topRole = member.roles.highest;

  return {
    guildId: member.guild.id,
    memberId: member.id,
    username: member.user.username,
    displayName: member.displayName,
    avatarUrl: member.displayAvatarURL({ extension: "png", size: 256, forceStatic: true }),
    bannerUrl: async () =>
      (await member.user.fetch().catch(() => member.user)).bannerURL({ extension: "png", size: 600, forceStatic: true }) ?? null,
    topRole: topRole.id === member.guild.id ? null : topRole.name,
    accountCreatedAt: member.user.createdAt,
    joinedAt: member.joinedAt,
    serverName: member.guild.name,
    serverIconUrl: member.guild.iconURL({ extension: "png", size: 256, forceStatic: true }),
    memberCount: member.guild.memberCount,
    nameOf: async (userId) =>
      (await member.guild.members.fetch(userId).catch(() => null))?.displayName ??
      (await member.client.users.fetch(userId).catch(() => null))?.displayName ??
      null,
  };
}

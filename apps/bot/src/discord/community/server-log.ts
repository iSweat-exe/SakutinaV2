import {
  ChannelType,
  type Guild,
  type GuildEmoji,
  type GuildMember,
  type NonThreadGuildBasedChannel,
  type PartialGuildMember,
  type Role,
  type VoiceState,
} from "discord.js";

import { openEvent, publish } from "@/discord/community/log-channel.ts";
import { overwriteChanges, permissionChanges, type OverwriteBits } from "@/discord/community/log-diff.ts";
import { tempVoiceBusy } from "@/discord/community/temp-voice.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { clamp, createPanel, type PanelField } from "@/discord/ui/panels.ts";
import type { LogEvent } from "@/domain/community/community-types.ts";
import { logger } from "@/shared/logger.ts";

const text = messages.serverLog;
/** Lignes détaillées au plus par champ : le journal n'est pas une archive. */
const MAX_LINES = 14;
const MAX_VALUE = 900;

type Tone = "success" | "warning" | "danger" | "info";
type Entry = Readonly<{ tone: Tone; title: string; description?: string; thumbnail?: string; fields?: readonly PanelField[] }>;

const id = (value: string): PanelField => ({ name: text.id, value: `\`${value}\`` });
const when = (timestamp: number | Date): string =>
  `<t:${Math.floor(Number(timestamp) / 1_000)}:f> (<t:${Math.floor(Number(timestamp) / 1_000)}:R>)`;
const before = (from: string, to: string) => text.change(from, to);
const yesNo = (value: boolean) => (value ? text.yes : text.no);
const quote = (value: string | null | undefined) => (value && value.trim() ? clamp(value.trim(), 200) : "—");

/** Une liste de lignes, bornée. */
function list(items: readonly string[], max = MAX_LINES): string {
  const shown = items.slice(0, max).join("\n");

  return clamp(items.length > max ? `${shown}\n${text.more(items.length - max)}` : shown, MAX_VALUE);
}

/** Un événement ne doit jamais gêner le reste du bot : toute erreur est notée, jamais remontée. */
async function guarded(what: string, run: () => Promise<void>): Promise<void> {
  try {
    await run();
  } catch (error) {
    logger.warn("Server log failed", { what, error: error instanceof Error ? error.message : String(error) });
  }
}

/** Ce qu'une restauration anti-nuke provoque n'est pas annoncé ligne par ligne : elle a son compte rendu. */
const RESTORE_EVENTS: ReadonlySet<LogEvent> = new Set([
  "member_role_add",
  "member_role_remove",
  "role_create",
  "role_update",
  "role_delete",
  "channel_create",
  "channel_update",
  "channel_delete",
]);

/** Publie une entrée si le journal de ce serveur est ouvert avec cette catégorie. */
async function write(context: HandlerContext, guild: Guild, event: LogEvent, entry: Entry): Promise<void> {
  if (RESTORE_EVENTS.has(event) && context.antiNuke.restoring(guild.id)) {
    return;
  }

  const settings = await openEvent(context, guild.id, event);

  if (!settings) {
    return;
  }

  await publish(
    guild.client,
    guild.id,
    settings.channelId,
    createPanel({
      category: "community",
      tone: entry.tone,
      title: entry.title,
      ...(entry.description ? { description: entry.description } : {}),
      ...(entry.thumbnail ? { thumbnail: entry.thumbnail } : {}),
      fields: entry.fields ?? [],
      footer: text.footer,
      timestamp: true,
    }),
  );
}

// --- Membres ---------------------------------------------------------------------------------------------------------

const roleMentions = (member: GuildMember | PartialGuildMember) =>
  [...member.roles.cache.values()]
    .filter((role) => role.id !== member.guild.id)
    .sort((a, b) => b.position - a.position)
    .map((role) => `<@&${role.id}>`);

/** Un membre arrive : qui, depuis quand son compte existe, combien de membres le serveur compte maintenant. */
export function logMemberJoin(context: HandlerContext, member: GuildMember): Promise<void> {
  return guarded("member join", () =>
    write(context, member.guild, "member_join", {
      tone: "success",
      title: text.memberJoined,
      description: `<@${member.id}> · ${member.user.username}${member.user.bot ? ` · ${text.bot}` : ""}`,
      thumbnail: member.user.displayAvatarURL({ size: 128 }),
      fields: [
        { name: text.accountCreated, value: when(member.user.createdAt) },
        { name: text.memberCount, value: String(member.guild.memberCount) },
        id(member.id),
      ],
    }),
  );
}

/** Un membre part (ou est expulsé, banni) : ses rôles et depuis quand il était là, quand Discord les connaît encore. */
export function logMemberLeave(context: HandlerContext, member: GuildMember | PartialGuildMember): Promise<void> {
  return guarded("member leave", () => {
    const user = member.user;
    const roles = roleMentions(member);

    return write(context, member.guild, "member_leave", {
      tone: "danger",
      title: text.memberLeft,
      description: user ? `<@${member.id}> · ${user.username}${user.bot ? ` · ${text.bot}` : ""}` : `<@${member.id}>`,
      ...(user ? { thumbnail: user.displayAvatarURL({ size: 128 }) } : {}),
      fields: [
        ...(member.joinedTimestamp ? [{ name: text.joinedAt, value: when(member.joinedTimestamp) }] : []),
        ...(roles.length > 0 ? [{ name: text.roles, value: list(roles) }] : []),
        id(member.id),
      ],
    });
  });
}

// --- Vocal -----------------------------------------------------------------------------------------------------------

/** Connexion, déconnexion ou changement de salon vocal (couper son micro ou partager l'écran n'en sont pas). */
export function logVoice(context: HandlerContext, oldState: VoiceState, newState: VoiceState): Promise<void> {
  return guarded("voice", () => {
    const member = newState.member ?? oldState.member;

    if (!member || member.user.bot || oldState.channelId === newState.channelId) {
      return Promise.resolve();
    }

    const who = `<@${member.id}>`;
    const entry = (tone: Tone, title: string, line: string): Entry => ({
      tone,
      title,
      description: line,
      thumbnail: member.user.displayAvatarURL({ size: 128 }),
      fields: [id(member.id)],
    });

    if (!oldState.channelId && newState.channelId) {
      return write(
        context,
        newState.guild,
        "voice_join",
        entry("success", text.voiceJoined, text.voiceJoinedLine(who, `<#${newState.channelId}>`)),
      );
    }

    if (oldState.channelId && !newState.channelId) {
      return write(
        context,
        oldState.guild,
        "voice_leave",
        entry("danger", text.voiceLeft, text.voiceLeftLine(who, `<#${oldState.channelId}>`)),
      );
    }

    return write(
      context,
      newState.guild,
      "voice_move",
      entry("info", text.voiceMoved, text.voiceMovedLine(who, `<#${oldState.channelId}>`, `<#${newState.channelId}>`)),
    );
  });
}

// --- Rôles -----------------------------------------------------------------------------------------------------------

const colorOf = (role: Role) => (role.color === 0 ? text.noColor : role.hexColor);

export function logRoleCreate(context: HandlerContext, role: Role): Promise<void> {
  return guarded("role create", () =>
    write(context, role.guild, "role_create", {
      tone: "success",
      title: text.roleCreated,
      description: `<@&${role.id}> · ${role.name}`,
      fields: [{ name: text.color, value: colorOf(role) }, id(role.id)],
    }),
  );
}

export function logRoleDelete(context: HandlerContext, role: Role): Promise<void> {
  return guarded("role delete", () =>
    write(context, role.guild, "role_delete", {
      tone: "danger",
      title: text.roleDeleted,
      description: role.name,
      fields: [{ name: text.color, value: colorOf(role) }, id(role.id)],
    }),
  );
}

/** Nom, couleur, affichage, mention et permissions : seul un déplacement dans la liste n'est pas journalisé. */
export function logRoleUpdate(context: HandlerContext, oldRole: Role, role: Role): Promise<void> {
  return guarded("role update", () => {
    const fields: PanelField[] = [];

    if (oldRole.name !== role.name) fields.push({ name: text.name, value: before(oldRole.name, role.name) });
    if (oldRole.color !== role.color) fields.push({ name: text.color, value: before(colorOf(oldRole), colorOf(role)) });
    if (oldRole.hoist !== role.hoist) fields.push({ name: text.hoist, value: before(yesNo(oldRole.hoist), yesNo(role.hoist)) });
    if (oldRole.mentionable !== role.mentionable)
      fields.push({ name: text.mentionable, value: before(yesNo(oldRole.mentionable), yesNo(role.mentionable)) });

    const { added, removed } = permissionChanges(oldRole.permissions.bitfield, role.permissions.bitfield);

    if (added.length > 0) fields.push({ name: text.permissionsAdded, value: list(added.map((name) => `• ${name}`)) });
    if (removed.length > 0) fields.push({ name: text.permissionsRemoved, value: list(removed.map((name) => `• ${name}`)) });

    if (fields.length === 0) {
      return Promise.resolve();
    }

    return write(context, role.guild, "role_update", {
      tone: "warning",
      title: text.roleUpdated,
      description: `<@&${role.id}> · ${role.name}`,
      fields: [...fields, id(role.id)],
    });
  });
}

/** Un rôle donné ou retiré à un membre (par un administrateur, un bot, ou une boutique). */
export function logMemberRoles(context: HandlerContext, oldMember: GuildMember, newMember: GuildMember): Promise<void> {
  return guarded("member roles", async () => {
    const added = newMember.roles.cache.filter((role) => !oldMember.roles.cache.has(role.id));
    const removed = oldMember.roles.cache.filter((role) => !newMember.roles.cache.has(role.id));

    for (const [roles, event, tone, title] of [
      [added, "member_role_add", "success", text.roleGiven],
      [removed, "member_role_remove", "danger", text.roleTaken],
    ] as const) {
      if (roles.size === 0) {
        continue;
      }

      await write(context, newMember.guild, event, {
        tone,
        title,
        description: `<@${newMember.id}>`,
        thumbnail: newMember.user.displayAvatarURL({ size: 128 }),
        fields: [{ name: text.role, value: list([...roles.values()].map((role) => `<@&${role.id}>`)) }, id(newMember.id)],
      });
    }
  });
}

// --- Salons ----------------------------------------------------------------------------------------------------------

function typeLabel(type: ChannelType): string {
  const names = text.channelTypes;

  switch (type) {
    case ChannelType.GuildText:
      return names.text;
    case ChannelType.GuildVoice:
      return names.voice;
    case ChannelType.GuildCategory:
      return names.category;
    case ChannelType.GuildAnnouncement:
      return names.announcement;
    case ChannelType.GuildStageVoice:
      return names.stage;
    case ChannelType.GuildForum:
      return names.forum;
    case ChannelType.GuildMedia:
      return names.media;
    default:
      return names.other;
  }
}

const parentName = (channel: NonThreadGuildBasedChannel) => channel.parent?.name ?? text.noCategory;

/** Les règles de permissions d'un salon, au format du comparateur. */
function overwritesOf(channel: NonThreadGuildBasedChannel): Map<string, OverwriteBits> {
  return new Map(
    [...channel.permissionOverwrites.cache.values()].map((overwrite) => [
      overwrite.id,
      { type: overwrite.type, allow: overwrite.allow.bitfield, deny: overwrite.deny.bitfield },
    ]),
  );
}

const targetOf = (guild: Guild, targetId: string, type: number) =>
  targetId === guild.id ? "@everyone" : type === 0 ? `<@&${targetId}>` : `<@${targetId}>`;

export function logChannelCreate(context: HandlerContext, channel: NonThreadGuildBasedChannel): Promise<void> {
  return guarded("channel create", () => {
    // Les vocaux temporaires vont et viennent sans cesse : ils ne sont pas annoncés.
    if (channel.type === ChannelType.GuildVoice && tempVoiceBusy(channel.guild.id)) {
      return Promise.resolve();
    }

    return write(context, channel.guild, "channel_create", {
      tone: "success",
      title: text.channelCreated,
      description: `<#${channel.id}> · ${channel.name}`,
      fields: [{ name: text.type, value: typeLabel(channel.type) }, { name: text.category, value: parentName(channel) }, id(channel.id)],
    });
  });
}

export function logChannelDelete(context: HandlerContext, channel: NonThreadGuildBasedChannel): Promise<void> {
  return guarded("channel delete", async () => {
    // Un vocal temporaire qui disparaît une fois vide n'est pas un événement.
    if (channel.type === ChannelType.GuildVoice && (await context.communityService.tempVoice(channel.id))) {
      return;
    }

    await write(context, channel.guild, "channel_delete", {
      tone: "danger",
      title: text.channelDeleted,
      description: channel.name,
      fields: [{ name: text.type, value: typeLabel(channel.type) }, { name: text.category, value: parentName(channel) }, id(channel.id)],
    });
  });
}

/** Nom, catégorie, sujet, mode lent, débit, limite et permissions : seul un déplacement dans la liste n'est pas journalisé. */
export function logChannelUpdate(
  context: HandlerContext,
  oldChannel: NonThreadGuildBasedChannel,
  channel: NonThreadGuildBasedChannel,
): Promise<void> {
  return guarded("channel update", () => {
    const fields: PanelField[] = [];

    if (oldChannel.name !== channel.name) fields.push({ name: text.name, value: before(oldChannel.name, channel.name) });
    if (oldChannel.parentId !== channel.parentId)
      fields.push({ name: text.category, value: before(parentName(oldChannel), parentName(channel)) });

    if ("topic" in oldChannel && "topic" in channel && oldChannel.topic !== channel.topic) {
      fields.push({ name: text.topic, value: `${quote(oldChannel.topic)}\n→ ${quote(channel.topic)}` });
    }

    if ("rateLimitPerUser" in oldChannel && "rateLimitPerUser" in channel && oldChannel.rateLimitPerUser !== channel.rateLimitPerUser) {
      fields.push({
        name: text.slowmode,
        value: before(text.slowmodeValue(oldChannel.rateLimitPerUser ?? 0), text.slowmodeValue(channel.rateLimitPerUser ?? 0)),
      });
    }

    if ("nsfw" in oldChannel && "nsfw" in channel && oldChannel.nsfw !== channel.nsfw) {
      fields.push({ name: text.nsfw, value: before(yesNo(oldChannel.nsfw), yesNo(channel.nsfw)) });
    }

    if ("bitrate" in oldChannel && "bitrate" in channel && oldChannel.bitrate !== channel.bitrate) {
      fields.push({ name: text.bitrate, value: before(text.bitrateValue(oldChannel.bitrate), text.bitrateValue(channel.bitrate)) });
    }

    if ("userLimit" in oldChannel && "userLimit" in channel && oldChannel.userLimit !== channel.userLimit) {
      fields.push({
        name: text.userLimit,
        value: before(text.userLimitValue(oldChannel.userLimit), text.userLimitValue(channel.userLimit)),
      });
    }

    for (const change of overwriteChanges(overwritesOf(oldChannel), overwritesOf(channel))) {
      fields.push({
        name: text.permissionsChanged,
        value: `${targetOf(channel.guild, change.id, change.type)}\n${list(change.lines.map((line) => `• ${line}`))}`,
      });
    }

    if (fields.length === 0) {
      return Promise.resolve();
    }

    return write(context, channel.guild, "channel_update", {
      tone: "warning",
      title: text.channelUpdated,
      description: `<#${channel.id}> · ${channel.name}`,
      fields: [...fields.slice(0, 12), id(channel.id)],
    });
  });
}

// --- Emojis ----------------------------------------------------------------------------------------------------------

export function logEmojiCreate(context: HandlerContext, emoji: GuildEmoji): Promise<void> {
  return guarded("emoji create", () =>
    write(context, emoji.guild, "emoji_create", {
      tone: "success",
      title: text.emojiCreated,
      description: `${emoji.toString()} · :${emoji.name}:`,
      thumbnail: emoji.imageURL({ size: 128 }),
      fields: [{ name: text.animated, value: yesNo(Boolean(emoji.animated)) }, id(emoji.id)],
    }),
  );
}

export function logEmojiUpdate(context: HandlerContext, oldEmoji: GuildEmoji, emoji: GuildEmoji): Promise<void> {
  return guarded("emoji update", () => {
    if (oldEmoji.name === emoji.name) {
      return Promise.resolve();
    }

    return write(context, emoji.guild, "emoji_update", {
      tone: "warning",
      title: text.emojiUpdated,
      description: emoji.toString(),
      thumbnail: emoji.imageURL({ size: 128 }),
      fields: [{ name: text.name, value: before(`:${oldEmoji.name}:`, `:${emoji.name}:`) }, id(emoji.id)],
    });
  });
}

export function logEmojiDelete(context: HandlerContext, emoji: GuildEmoji): Promise<void> {
  return guarded("emoji delete", () =>
    write(context, emoji.guild, "emoji_delete", {
      tone: "danger",
      title: text.emojiDeleted,
      description: `:${emoji.name}:`,
      thumbnail: emoji.imageURL({ size: 128 }),
      fields: [{ name: text.animated, value: yesNo(Boolean(emoji.animated)) }, id(emoji.id)],
    }),
  );
}

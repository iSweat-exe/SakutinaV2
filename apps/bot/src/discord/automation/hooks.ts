import type {
  GuildBan,
  GuildMember,
  Message,
  MessageReaction,
  PartialGuildMember,
  PartialMessageReaction,
  PartialUser,
  User,
  VoiceState,
} from "discord.js";

import type { HandlerContext } from "@/discord/handler-context.ts";
import type { LedgerEntry, Account } from "@/domain/economy/economy-types.ts";
import type { ProgressNotice } from "@/domain/progress/progress-service.ts";
import { logger } from "@/shared/logger.ts";
import { AUTOMATION_LIMITS } from "@/domain/automation/automation-types.ts";

/** Au plus 50 rôles sont envoyés à une condition : un membre n'en porte pas davantage en pratique, et la liste reste bornée. */
const MAX_ROLES = 50;

const DAY_MS = 86_400_000;
/** Voice sessions the voice triggers time, only for servers that have such an automation; bounded and dropped after a day. */
const MAX_VOICE_SESSIONS = 10_000;
const voiceSince = new Map<string, number>();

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
        message_id: message.id,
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

/** A member leaves (never a bot): only counts, since the member is gone. */
export async function fireMemberLeave(context: HandlerContext, member: GuildMember | PartialGuildMember): Promise<void> {
  const { automationService } = context;

  if (member.user?.bot || !(await automationService.has(member.guild.id, "member_leave"))) {
    return;
  }

  await automationService.fire({
    guildId: member.guild.id,
    kind: "member_leave",
    memberId: member.id,
    channelId: null,
    fields: {
      member_count: member.guild.memberCount,
      days_in_server: member.joinedTimestamp ? Math.max(0, Math.floor((Date.now() - member.joinedTimestamp) / DAY_MS)) : 0,
    },
    depth: 0,
  });
}

export async function fireMemberBan(context: HandlerContext, ban: GuildBan): Promise<void> {
  const { automationService } = context;

  if (ban.user.bot || !(await automationService.has(ban.guild.id, "member_ban"))) {
    return;
  }

  await automationService.fire({
    guildId: ban.guild.id,
    kind: "member_ban",
    memberId: ban.user.id,
    channelId: null,
    fields: { member_count: ban.guild.memberCount },
    depth: 0,
  });
}

/** Joining, leaving or moving between voice channels (a move is a departure followed by an arrival). */
export async function fireVoice(context: HandlerContext, oldState: VoiceState, newState: VoiceState): Promise<void> {
  const { automationService } = context;
  const member = newState.member ?? oldState.member;

  if (!member || member.user.bot || oldState.channelId === newState.channelId) {
    return;
  }

  const guildId = newState.guild.id;
  const key = `${guildId}:${member.id}`;
  const now = Date.now();

  if (oldState.channelId && (await automationService.has(guildId, "voice_leave"))) {
    const since = voiceSince.get(key);

    await automationService.fire({
      guildId,
      kind: "voice_leave",
      memberId: member.id,
      channelId: oldState.channelId,
      fields: { channel_id: oldState.channelId, minutes: since === undefined ? 0 : Math.max(0, Math.floor((now - since) / 60_000)) },
      depth: 0,
    });
  }

  voiceSince.delete(key);

  if (newState.channelId && (await automationService.has(guildId, "voice_join"))) {
    for (const [id, at] of voiceSince) {
      if (voiceSince.size < MAX_VOICE_SESSIONS && now - at < DAY_MS) {
        break;
      }

      voiceSince.delete(id);
    }

    voiceSince.set(key, now);
    await automationService.fire({
      guildId,
      kind: "voice_join",
      memberId: member.id,
      channelId: newState.channelId,
      fields: { channel_id: newState.channelId, members_in_channel: newState.channel?.members.size ?? 0 },
      depth: 0,
    });
  }
}

/** A reaction is added. Only the emoji, the channel and the message id are read: never the text of the message. */
export async function fireReaction(
  context: HandlerContext,
  reaction: MessageReaction | PartialMessageReaction,
  user: User | PartialUser,
): Promise<void> {
  const { automationService } = context;
  const guildId = reaction.message.guildId;

  if (user.bot || !guildId || !(await automationService.has(guildId, "reaction_add"))) {
    return;
  }

  const member = reaction.message.guild?.members.cache.get(user.id);

  await automationService.fire({
    guildId,
    kind: "reaction_add",
    memberId: user.id,
    channelId: reaction.message.channelId,
    fields: {
      channel_id: reaction.message.channelId,
      message_id: reaction.message.id,
      emoji: reaction.emoji.name ?? reaction.emoji.id ?? "",
      author_role_ids: [...(member?.roles.cache.keys() ?? [])].slice(0, MAX_ROLES),
    },
    depth: 0,
  });
}

/** Level-ups, quests and job levels, announced by the progression service. */
export function fireProgressNotice(context: HandlerContext, notice: ProgressNotice): void {
  const { automationService } = context;

  const fire = (kind: "level_up" | "quest_completed" | "job_level_up", fields: Record<string, string | number>) =>
    void (async () => {
      if (await automationService.has(notice.guildId, kind)) {
        await automationService.fire({
          guildId: notice.guildId,
          kind,
          memberId: "memberId" in notice ? notice.memberId : null,
          channelId: null,
          fields,
          depth: 0,
        });
      }
    })().catch((error: unknown) =>
      logger.warn("Automation trigger failed", { kind, error: error instanceof Error ? error.message : String(error) }),
    );

  if (notice.kind === "level") {
    fire("level_up", { level: notice.level, previous_level: notice.level - 1 });
  } else if (notice.kind === "quest") {
    fire("quest_completed", { quest_id: notice.id, period: notice.period });
  } else if (notice.kind === "job") {
    fire("job_level_up", { job: notice.id, level: notice.level });
  }
}

const CASINO_WIN = /^casino:[a-z0-9-]+:(win|jackpot)$/;

/** Casino wins and shop purchases, read from the ledger (every entry passes here: the check is a prefix test first). */
export function fireLedgerEntry(context: HandlerContext, entry: LedgerEntry, account: Account): void {
  const { automationService } = context;
  const kind =
    entry.kind === "earn" && CASINO_WIN.test(entry.reason)
      ? "casino_win"
      : entry.kind === "spend" && entry.reason.startsWith("shop:buy:")
        ? "shop_purchase"
        : null;

  if (kind === null) {
    return;
  }

  void (async () => {
    if (await automationService.has(entry.guildId, kind)) {
      await automationService.fire({
        guildId: entry.guildId,
        kind,
        memberId: entry.memberId,
        channelId: null,
        fields: { amount: entry.amount, balance: account.wallet },
        depth: 0,
      });
    }
  })().catch((error: unknown) =>
    logger.warn("Automation trigger failed", { kind, error: error instanceof Error ? error.message : String(error) }),
  );
}

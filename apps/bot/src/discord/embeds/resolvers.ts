import { PROFESSIONS, type DesignValues } from "@sakutina/embed-design";

import { formatNumber, formatVoiceTime } from "@/discord/formatting.ts";
import type { EmbedSubject } from "@/discord/embeds/subject.ts";
import type { HandlerContext } from "@/discord/handler-context.ts";
import { messages } from "@/discord/messages.ts";
import { progressOf, xpForLevel } from "@/domain/community/xp.ts";
import { partnerOf } from "@/domain/social/social-types.ts";
import { fetchBytes } from "@/shared/fetch-bytes.ts";

export type EmbedServices = Pick<
  HandlerContext,
  "activityService" | "economyService" | "communityService" | "professionService" | "shopService" | "guildService" | "socialService"
>;

type Partial3 = { text: Record<string, string>; images: Record<string, Uint8Array | undefined>; ratios: Record<string, number> };

/** Fills part of the values; each resolver runs only when the design reads one of its variables. */
type Resolver = Readonly<{
  prefixes: readonly string[];
  run: (subject: EmbedSubject, services: EmbedServices, into: Partial3) => Promise<void>;
}>;

const PICTURE_TIMEOUT_MS = 3_000;
const PICTURE_MAX_BYTES = 2 * 1024 * 1024;
/** The economy rank is read from the top of the leaderboard; beyond it the rank is shown as unknown. */
const RANK_DEPTH = 100;

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", year: "numeric" });
const picture = (url: string | null) =>
  url ? fetchBytes(url, { timeoutMs: PICTURE_TIMEOUT_MS, maxBytes: PICTURE_MAX_BYTES }) : Promise.resolve(null);

const RESOLVERS: readonly Resolver[] = [
  {
    prefixes: ["member."],
    async run(subject, _services, into) {
      Object.assign(into.text, {
        "member.username": subject.username,
        "member.displayName": subject.displayName,
        "member.topRole": subject.topRole ?? "",
        "member.createdAt": dateFormat.format(subject.accountCreatedAt),
        "member.joinedAt": subject.joinedAt ? dateFormat.format(subject.joinedAt) : "",
      });
      const [avatar, banner] = await Promise.all([picture(subject.avatarUrl), subject.bannerUrl().then(picture)]);

      into.images["member.avatar"] = avatar ?? undefined;
      into.images["member.banner"] = banner ?? undefined;
    },
  },
  {
    prefixes: ["economy."],
    async run(subject, { economyService }, into) {
      const [account, top] = await Promise.all([
        economyService.getAccount(subject.guildId, subject.memberId),
        economyService.leaderboard(subject.guildId, RANK_DEPTH),
      ]);
      const position = top.findIndex((entry) => entry.memberId === subject.memberId);

      Object.assign(into.text, {
        "economy.wallet": formatNumber(account.wallet),
        "economy.bank": formatNumber(account.bank),
        "economy.netWorth": formatNumber(account.wallet + account.bank),
        "economy.rank": position === -1 ? "—" : String(position + 1),
      });
    },
  },
  {
    prefixes: ["activity."],
    async run(subject, { activityService, communityService }, into) {
      const [totals, record] = await Promise.all([
        activityService.totalsForMember(subject.guildId, subject.memberId),
        communityService.xp(subject.guildId, subject.memberId),
      ]);
      const xp = record?.xp ?? 0;
      const { level, into: gained, needed } = progressOf(xp);

      Object.assign(into.text, {
        "activity.messages": formatNumber(totals.messages),
        "activity.voiceMinutes": formatNumber(Math.floor(totals.voiceSeconds / 60)),
        "activity.voiceTime": formatVoiceTime(totals.voiceSeconds),
        "activity.level": formatNumber(level),
        "activity.xp": formatNumber(xp),
        "activity.xpNext": formatNumber(xpForLevel(level + 1)),
      });
      into.ratios["activity.progress"] = needed > 0 ? gained / needed : 0;
    },
  },
  {
    prefixes: ["social."],
    async run(subject, { socialService }, into) {
      // The partner is shown only while marriage is open on this server, as /me card always did.
      const marriage = (await socialService.marriageOpen(subject.guildId)) ? await socialService.marriageOf(subject.memberId) : null;
      const partner = marriage ? await subject.nameOf(partnerOf(marriage, subject.memberId)) : null;

      into.text["social.partnerLine"] = partner ? `${messages.card.labels.partner} : ${partner}` : "";
    },
  },
  {
    prefixes: ["server.", "jobs.", "inventory."],
    async run(subject, { guildService, professionService, shopService }, into) {
      const [settings, statuses, professionStacks, shop] = await Promise.all([
        guildService.settings(subject.guildId),
        professionService.overview(subject.guildId, subject.memberId),
        professionService.inventory(subject.guildId, subject.memberId),
        shopService.inventory(subject.guildId, subject.memberId),
      ]);

      Object.assign(into.text, {
        "server.name": subject.serverName,
        "server.memberCount": formatNumber(subject.memberCount),
        "server.currency": settings.currencyName,
        "inventory.count": formatNumber(
          professionStacks.stacks.reduce((sum, stack) => sum + stack.quantity, 0) +
            shop.stacks.reduce((sum, stack) => sum + stack.quantity, 0),
        ),
      });

      for (const { id } of PROFESSIONS) {
        const status = statuses.find((entry) => entry.professionId === id);

        into.text[`jobs.${id}.level`] = status?.unlocked ? formatNumber(status.level) : "0";
        into.text[`jobs.${id}.xp`] = status?.unlocked ? formatNumber(status.xp) : "0";
      }

      into.images["server.icon"] = (await picture(subject.serverIconUrl)) ?? undefined;
    },
  },
];

/** Resolves only the variables a design uses, from the bot's services; a failing group leaves its variables empty. */
export async function resolveValues(subject: EmbedSubject, services: EmbedServices, used: ReadonlySet<string>): Promise<DesignValues> {
  const into: Partial3 = { text: {}, images: {}, ratios: {} };
  const needed = RESOLVERS.filter((resolver) => [...used].some((name) => resolver.prefixes.some((prefix) => name.startsWith(prefix))));

  await Promise.all(needed.map((resolver) => resolver.run(subject, services, into).catch(() => undefined)));

  return into;
}

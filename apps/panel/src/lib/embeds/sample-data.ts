import { snowflakeDate, valuesFromFacts, variableOf, type ProfileFacts } from "@sakutina/embed-design";
import type { DevEmbedGuild, DevEmbedSamples } from "@/lib/panel-db/dev-embed-samples/dev-embed-samples-schema";

/** The signed-in developer, as the editor's preview data: who they are, and their numbers on each server the bot shares with them. */
export type PreviewAccount = Readonly<{
  discordId: string | null;
  displayName: string | null;
  username: string | null;
  /** Discord CDN URL of the session's avatar, when it has one. */
  avatarUrl: string | null;
  guilds: ReadonlyArray<DevEmbedGuild>;
}>;

/** What a profile fills in the preview; anything absent keeps the catalogue's example. Images are Discord CDN URLs. */
export type PreviewSample = Readonly<{
  text: Readonly<Record<string, string>>;
  ratios: Readonly<Record<string, number>>;
  imageUrls: Readonly<Record<string, string>>;
}>;

export const NO_SAMPLE: PreviewSample = { text: {}, ratios: {}, imageUrls: {} };

export const discordAvatarUrl = (userId: string, hash: string): string =>
  `https://cdn.discordapp.com/avatars/${userId}/${hash}.png?size=256`;
export const discordIconUrl = (guildId: string, hash: string): string => `https://cdn.discordapp.com/icons/${guildId}/${hash}.png?size=256`;

/** The account of the signed-in user: their session identity (name, avatar) and what the database says about them. */
export function buildPreviewAccount(
  user: Readonly<{ discordId: string | null; name: string; handle: string; avatarUrl: string | null }> | null,
  samples: DevEmbedSamples | null,
): PreviewAccount | null {
  if (!user && !samples) {
    return null;
  }

  return {
    discordId: samples?.discordId ?? user?.discordId ?? null,
    displayName: user?.name ?? null,
    username: user?.handle ? user.handle.replace(/^@/, "") : null,
    avatarUrl: user?.avatarUrl ?? null,
    guilds: samples?.guilds ?? [],
  };
}

/** The sample for one server (or none: only the account's own identity). Pure; nothing leaves the browser. */
export function previewSample(account: PreviewAccount | null, guildId: string | null): PreviewSample {
  if (!account) {
    return NO_SAMPLE;
  }

  const guild = account.guilds.find((candidate) => candidate.guildId === guildId);
  const created = account.discordId ? snowflakeDate(account.discordId) : null;
  const username = guild?.username ?? account.username;
  const displayName = guild?.displayName ?? account.displayName;
  const facts: ProfileFacts = {
    ...(username ? { username } : {}),
    ...(displayName ? { displayName } : {}),
    ...(created ? { createdAt: created } : {}),
    ...(guild
      ? {
          joinedAt: guild.joinedAt ? new Date(guild.joinedAt) : null,
          serverName: guild.name,
          memberCount: guild.memberCount,
          currency: guild.currency,
          xp: guild.xp,
          messages: guild.messages,
          voiceSeconds: guild.voiceSeconds,
          wallet: guild.wallet,
          bank: guild.bank,
          rank: guild.rank,
          jobs: guild.jobs,
        }
      : {}),
  };
  const { text, ratios } = valuesFromFacts(facts);
  const imageUrls: Record<string, string> = {};
  const avatar = guild?.avatar && account.discordId ? discordAvatarUrl(account.discordId, guild.avatar) : account.avatarUrl;

  if (avatar) {
    imageUrls["member.avatar"] = avatar;
  }

  if (guild?.icon) {
    imageUrls["server.icon"] = discordIconUrl(guild.guildId, guild.icon);
  }

  return { text, ratios, imageUrls };
}

/** Discord CDN pictures only (avatars, icons, banners): what the preview route accepts to download on the editor's behalf. */
const CDN_PICTURE =
  /^https:\/\/cdn\.discordapp\.com\/(?:avatars|icons|banners)\/\d{5,25}\/[A-Za-z0-9_]{1,64}\.(?:png|jpe?g|webp)(?:\?size=\d{2,4})?$/;

/** The image entries of a preview request that point at an image variable and a Discord CDN picture; everything else is dropped. */
export function safeImageUrls(value: unknown): Readonly<Record<string, string>> {
  const found: Record<string, string> = {};

  if (typeof value !== "object" || value === null) {
    return found;
  }

  for (const [name, url] of Object.entries(value as Record<string, unknown>).slice(0, 6)) {
    if (variableOf(name)?.type === "image" && typeof url === "string" && CDN_PICTURE.test(url)) {
      found[name] = url;
    }
  }

  return found;
}

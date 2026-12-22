import type { PGlite } from "@electric-sql/pglite";

import { memberId } from "./shared.ts";

const GENERAL = "1500000000000000001";

/** Filters, offences and checked messages for the Auto-Mod page. */
export async function seedAutomod(client: PGlite, guildId: string, now: number): Promise<void> {
  await client.query(
    "UPDATE guild_settings SET automod_spam = true, automod_mentions = true, automod_words = true, automod_caps = true, automod_invites = true, automod_rules = $2::jsonb WHERE guild_id = $1",
    [guildId, JSON.stringify({ spam: { exempt_role_ids: ["1600000000000000001"] } })],
  );
  const filters = [
    ["Fake Nitro", "free\\s*nitro|discord-?gift", "all", [], "all", [], "ladder"],
    ["Self-promo", "(twitch\\.tv|youtu\\.be)/\\S+", "except", [GENERAL], "only", ["1600000000000000004"], "delete"],
  ] as const;

  for (const [name, pattern, channelMode, channelIds, roleMode, roleIds, action] of filters) {
    await client.query(
      "INSERT INTO automod_filter (guild_id, name, pattern, channel_mode, channel_ids, role_mode, role_ids, action) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)",
      [guildId, name, pattern, channelMode, [...channelIds], roleMode, [...roleIds], action],
    );
  }

  // Rule, outcome, minutes, minutes ago and how many such offences.
  const offences: Array<[string, string, number | null, number, number]> = [
    ["invites", "deleted", null, 4, 1],
    ["spam", "muted", 10, 31, 1],
    ["caps", "deleted", null, 65, 1],
    ["mentions", "warned", null, 190, 1],
    ["links", "deleted", null, 300, 1],
    ["spam", "deleted", null, 2_000, 20],
    ["invites", "deleted", null, 3_000, 8],
    ["caps", "deleted", null, 3_500, 6],
    ["mentions", "warned", null, 4_000, 2],
    ["links", "deleted", null, 4_500, 5],
    ["words", "deleted", null, 5_000, 2],
    ["filter", "deleted", null, 5_500, 4],
  ];
  let member = 30;

  for (const [rule, outcome, minutes, ago, times] of offences) {
    for (let index = 0; index < times; index++) {
      await client.query(
        "INSERT INTO automod_offence (guild_id, member_id, rule, filter_id, channel_id, outcome, minutes, ladder, created_at) VALUES ($1, $2, $3, (SELECT min(id) FROM automod_filter WHERE guild_id = $1 AND $3 = 'filter'), $4, $5, $6, $7, $8)",
        [guildId, memberId(member), rule, GENERAL, outcome, minutes, outcome !== "deleted", new Date(now - (ago + index) * 60_000)],
      );
    }

    member += 1;
  }

  for (let day = 0; day < 7; day++) {
    await client.query("INSERT INTO automod_daily (guild_id, day, checked) VALUES ($1, $2, $3)", [
      guildId,
      new Date(now - day * 86_400_000).toISOString().slice(0, 10),
      1_600 + day * 61,
    ]);
  }
}

import { expect, test } from "bun:test";
import { parseDevEmbedSamples } from "./dev-embed-samples-schema";

const guild = {
  guild_id: "g",
  name: "Uwu",
  icon: null,
  member_count: 12,
  currency: "coins",
  display_name: "Mika",
  username: "mika",
  avatar: "abc",
  joined_at: "2024-01-03T00:00:00Z",
  xp: 150,
  messages: 5,
  voice_seconds: 600,
  wallet: 10,
  bank: 20,
  rank: 2,
  jobs: { farming: 3 },
};

test("parseDevEmbedSamples accepte la forme de la fonction SQL", () => {
  const parsed = parseDevEmbedSamples({
    discord_id: "42",
    guilds: [guild, { ...guild, guild_id: "h", wallet: null, bank: null, rank: null }],
  });

  expect(parsed?.discordId).toBe("42");
  expect(parsed?.guilds[0]).toMatchObject({ guildId: "g", currency: "coins", voiceSeconds: 600, rank: 2, jobs: { farming: 3 } });
  expect(parsed?.guilds[1]).toMatchObject({ wallet: null, rank: null });
});

test("parseDevEmbedSamples refuse ce qui n'a pas la forme attendue", () => {
  expect(parseDevEmbedSamples(null)).toBeNull();
  expect(parseDevEmbedSamples({})).toBeNull();
  expect(parseDevEmbedSamples({ discord_id: "1", guilds: [{ ...guild, xp: -1 }] })).toBeNull();
  expect(parseDevEmbedSamples({ discord_id: "1", guilds: [{ ...guild, jobs: { farming: "x" } }] })).toBeNull();
  expect(parseDevEmbedSamples({ discord_id: "1", guilds: [{ ...guild, name: undefined }] })).toBeNull();
});

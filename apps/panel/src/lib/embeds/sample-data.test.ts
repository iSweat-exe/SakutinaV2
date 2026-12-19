import { expect, test } from "bun:test";
import type { DevEmbedGuild } from "@/lib/panel-db/dev-embed-samples/dev-embed-samples-schema";
import { buildPreviewAccount, previewSample, safeImageUrls } from "./sample-data";

const guild: DevEmbedGuild = {
  guildId: "1317931106993180763",
  name: "Uwu Server",
  icon: "iconhash",
  memberCount: 1842,
  currency: "coins",
  displayName: "Mika (guild)",
  username: "mika",
  avatar: "avhash",
  joinedAt: "2024-01-03T00:00:00Z",
  xp: 150,
  messages: 1204,
  voiceSeconds: 11_100,
  wallet: 12_450,
  bank: 250_000,
  rank: 4,
  jobs: { farming: 5 },
};

const user = {
  discordId: "175928847299117063",
  name: "Mika",
  handle: "@mika",
  avatarUrl: "https://cdn.discordapp.com/avatars/175928847299117063/session.png",
};
const account = buildPreviewAccount(user, {
  discordId: "175928847299117063",
  guilds: [guild, { ...guild, guildId: "2", name: "Other", avatar: null, icon: null, wallet: null, bank: null, rank: null }],
});

test("fills the preview with the member's identity and numbers on the chosen server", () => {
  const sample = previewSample(account, guild.guildId);

  expect(sample.text).toMatchObject({
    "member.displayName": "Mika (guild)",
    "member.username": "mika",
    "member.createdAt": expect.stringContaining("2016"),
    "server.name": "Uwu Server",
    "server.currency": "coins",
    "economy.wallet": "12,5 k",
    "economy.rank": "4",
    "activity.messages": "1 204",
    "activity.voiceTime": "3 h 05 min",
    "activity.level": "1",
    "jobs.farming.level": "5",
  });
  expect(sample.ratios["activity.progress"]).toBeCloseTo(50 / 300);
  expect(sample.imageUrls).toEqual({
    "member.avatar": "https://cdn.discordapp.com/avatars/175928847299117063/avhash.png?size=256",
    "server.icon": "https://cdn.discordapp.com/icons/1317931106993180763/iconhash.png?size=256",
  });
});

test("falls back to the session's avatar and leaves out what the server does not know", () => {
  const sample = previewSample(account, "2");

  expect(sample.imageUrls).toEqual({ "member.avatar": user.avatarUrl });
  expect(sample.text["economy.wallet"]).toBeUndefined();
  expect(sample.text["activity.messages"]).toBe("1 204");
});

test("without a server only the account's identity is used, and without an account nothing", () => {
  const sample = previewSample(account, null);

  expect(Object.keys(sample.text).sort()).toEqual(["member.createdAt", "member.displayName", "member.username"]);
  expect(previewSample(null, null)).toEqual({ text: {}, ratios: {}, imageUrls: {} });
  expect(buildPreviewAccount(null, null)).toBeNull();
});

test("safeImageUrls keeps only Discord CDN pictures for image variables", () => {
  expect(
    safeImageUrls({
      "member.avatar": "https://cdn.discordapp.com/avatars/175928847299117063/abc.png?size=256",
      "member.banner": "https://evil.example/banners/1/a.png",
      "server.icon": "https://cdn.discordapp.com/icons/1317931106993180763/a_b.webp",
      "economy.wallet": "https://cdn.discordapp.com/avatars/175928847299117063/abc.png",
      "member.username": 5,
    }),
  ).toEqual({
    "member.avatar": "https://cdn.discordapp.com/avatars/175928847299117063/abc.png?size=256",
    "server.icon": "https://cdn.discordapp.com/icons/1317931106993180763/a_b.webp",
  });
  expect(safeImageUrls(null)).toEqual({});
});

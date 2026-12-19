import { expect, test } from "bun:test";

import { resolveValues, type EmbedServices } from "@/discord/embeds/resolvers.ts";
import type { EmbedSubject } from "@/discord/embeds/subject.ts";

const subject: EmbedSubject = {
  guildId: "g",
  memberId: "m",
  username: "mika",
  displayName: "Mika",
  avatarUrl: "",
  bannerUrl: async () => null,
  topRole: null,
  accountCreatedAt: new Date("2019-03-12"),
  joinedAt: null,
  serverName: "Uwu",
  serverIconUrl: null,
  memberCount: 12,
};

function services(calls: string[]): EmbedServices {
  const trap = (name: string) => () => {
    calls.push(name);
    throw new Error(`${name} must not be called`);
  };

  return {
    economyService: {
      getAccount: async () => (calls.push("economy"), { wallet: 1200, bank: 300 }),
      leaderboard: async () => [{ memberId: "x" }, { memberId: "m" }],
    },
    activityService: { totalsForMember: async () => (calls.push("activity"), { messages: 5, voiceSeconds: 600 }) },
    communityService: { xp: async () => ({ xp: 150, rank: 3 }) },
    professionService: { overview: trap("professions"), inventory: trap("professions") },
    shopService: { inventory: trap("shop") },
    guildService: { settings: trap("guild") },
  } as unknown as EmbedServices;
}

test("only the groups a design reads are resolved", async () => {
  const calls: string[] = [];
  const values = await resolveValues(subject, services(calls), new Set(["economy.wallet", "economy.rank"]));

  expect(calls).toEqual(["economy"]);
  expect(values.text["economy.rank"]).toBe("2");
  expect(values.text["economy.netWorth"]).toBe("1 500");
});

test("activity resolves the level, XP and a 0–1 progress ratio", async () => {
  const values = await resolveValues(subject, services([]), new Set(["activity.progress"]));

  // 150 XP: level 1 (100 XP), 50 of the 300 needed to reach level 2.
  expect(values.text["activity.level"]).toBe("1");
  expect(values.ratios["activity.progress"]).toBeCloseTo(50 / 300);
  expect(values.text["activity.voiceTime"]).toBe("10 min");
});

test("a failing group leaves its variables empty instead of failing the render", async () => {
  const values = await resolveValues(subject, services([]), new Set(["server.name"]));

  expect(values.text["server.name"]).toBeUndefined();
});

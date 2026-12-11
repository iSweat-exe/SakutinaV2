import { expect, test } from "bun:test";

import { MemoryEconomyStore } from "@/database/in-memory/memory-economy-store.ts";
import { MemoryProgressStore } from "@/database/in-memory/memory-progress-store.ts";
import { messages } from "@/discord/messages.ts";
import { EconomyService } from "@/domain/economy/economy-service.ts";
import { ProgressService, type ProgressNotice, type RewardPayer } from "@/domain/progress/progress-service.ts";
import { DEFAULT_PROGRESS_SETTINGS } from "@/domain/progress/progress-types.ts";
import {
  COMMUNITY_QUESTS,
  DAILY_QUESTS,
  QUESTS,
  WEEKLY_QUESTS,
  communityGoal,
  drawCommunityQuest,
  drawQuests,
  periodStart,
} from "@/domain/progress/quests.ts";

const GUILD = "g";

test("chaque quête a son texte français, et les identifiants sont uniques", () => {
  const ids = [...QUESTS, ...COMMUNITY_QUESTS].map((def) => def.id);

  expect(new Set(ids).size).toBe(ids.length);
  expect(Object.keys(messages.progress.questTexts).sort()).toEqual([...ids].sort());
});

test("la période suit le fuseau du serveur : minuit à Paris, lundi pour la semaine", () => {
  // 2026-12-09 (mercredi) 23:30 UTC = 00:30 le jeudi 10 à Paris.
  const now = new Date(Date.UTC(2026, 11, 9, 23, 30));

  expect(periodStart(now, "Europe/Paris", "daily")).toBe("2026-12-10");
  expect(periodStart(now, "UTC", "daily")).toBe("2026-12-09");
  expect(periodStart(now, "Europe/Paris", "weekly")).toBe("2026-12-07");
  expect(periodStart(new Date(Date.UTC(2026, 11, 13, 12)), "Europe/Paris", "weekly")).toBe("2026-12-07");
  expect(periodStart(new Date(Date.UTC(2026, 11, 14, 12)), "Europe/Paris", "weekly")).toBe("2026-12-14");
});

test("le tirage donne 3 quêtes différentes de la bonne période, toujours les mêmes pour le même membre et la même période", () => {
  const first = drawQuests(GUILD, "a", "daily", "2026-12-10");

  expect(first).toHaveLength(3);
  expect(new Set(first.map((def) => def.id)).size).toBe(3);
  expect(first.every((def) => DAILY_QUESTS.includes(def))).toBe(true);
  expect(drawQuests(GUILD, "a", "daily", "2026-12-10")).toEqual(first);
  expect(drawQuests(GUILD, "a", "weekly", "2026-12-07").every((def) => WEEKLY_QUESTS.includes(def))).toBe(true);
  expect(
    new Set(
      [...Array(30).keys()].map((index) =>
        drawQuests(GUILD, `m${index}`, "daily", "2026-12-10")
          .map((def) => def.id)
          .join(),
      ),
    ).size,
  ).toBeGreaterThan(5);
  expect(drawCommunityQuest(GUILD, "2026-12-07")).toEqual(drawCommunityQuest(GUILD, "2026-12-07"));
});

test("l'objectif de la communauté suit les membres, avec un plancher et un plafond", () => {
  const def = COMMUNITY_QUESTS[0]!;

  expect(communityGoal(def, 0)).toBe(def.perMember * 5);
  expect(communityGoal(def, 50)).toBe(def.perMember * 50);
  expect(communityGoal(def, 150)).toBe(def.perMember * 100);
  expect(communityGoal(def, 5000)).toBe(def.perMember * 275);
});

function setup() {
  const clock = { now: Date.UTC(2026, 11, 9, 10) };
  const economyStore = new MemoryEconomyStore();
  const economy = new EconomyService(economyStore, () => new Date(clock.now));
  const store = new MemoryProgressStore();
  const payer: RewardPayer = {
    reserve: async (guildId) => (await economy.pools(guildId)).reserve,
    pay: (guildId, memberId, amount, key, reason) => economy.payReward(guildId, memberId, amount, key, reason),
    mint: (guildId, bp) => economy.mintCommunity(guildId, bp),
  };
  const service = new ProgressService(store, payer, () => new Date(clock.now));
  const notices: ProgressNotice[] = [];

  service.onNotice((notice) => notices.push(notice));
  store.configured.set(GUILD, { ...DEFAULT_PROGRESS_SETTINGS, enabled: true });
  store.featureSettings.set(GUILD, { questsEnabled: true });
  store.members.set(GUILD, 10);

  return { clock, economyStore, economy, store, service, notices };
}

test("quêtes fermées par défaut : rien ne bouge", async () => {
  const { service, store, notices } = setup();

  store.featureSettings.set(GUILD, { questsEnabled: false });
  service.note(GUILD, "a", "messages", 500);
  await service.flush();

  expect(notices.filter((notice) => notice.kind === "quest")).toEqual([]);
  expect((await service.questBoard(GUILD, "a")).community).toBeNull();
});

test("une quête du jour terminée paie XP et pièces de la réserve, une seule fois", async () => {
  const { service, economy, notices } = setup();
  const [quest] = drawQuests(GUILD, "a", "daily", "2026-12-09");
  const reserveBefore = (await economy.pools(GUILD)).reserve;

  service.note(GUILD, "a", quest!.metric, quest!.goal + 5);
  await service.flush();
  service.note(GUILD, "a", quest!.metric, 5);
  await service.flush();

  const done = notices.filter((notice) => notice.kind === "quest" && notice.id === quest!.id);

  expect(done).toHaveLength(1);
  expect(done[0]).toMatchObject({ kind: "quest", memberId: "a", period: "daily", xp: quest!.xp });
  expect((await economy.pools(GUILD)).reserve).toBeLessThan(reserveBefore);
  expect((await service.questBoard(GUILD, "a")).daily.find((view) => view.def.id === quest!.id)).toMatchObject({ progress: quest!.goal });
});

test("le lendemain, de nouvelles quêtes repartent de zéro", async () => {
  const { service, clock } = setup();
  const [quest] = drawQuests(GUILD, "a", "daily", "2026-12-09");

  service.note(GUILD, "a", quest!.metric, 1);
  await service.flush();
  clock.now += 24 * 3_600_000;

  const board = await service.questBoard(GUILD, "a");

  expect(board.daily.every((view) => view.progress === 0 || view.def.id !== quest!.id)).toBe(true);
});

test("la quête communautaire terminée fait entrer de l'argent dans la réserve, plafonné, et donne de l'XP aux participants", async () => {
  const { service, economy, economyStore, notices } = setup();
  const week = periodStart(new Date(Date.UTC(2026, 11, 9, 10)), "Europe/Paris", "weekly");
  const def = drawCommunityQuest(GUILD, week);
  const goal = communityGoal(def, 10);
  const supplyBefore = economyStore.moneySupply(GUILD);
  const reserveBefore = (await economy.pools(GUILD)).reserve;

  service.note(GUILD, "a", def.metric, Math.ceil(goal / 2));
  service.note(GUILD, "b", def.metric, goal);
  await service.flush();

  const done = notices.find((notice) => notice.kind === "community");

  expect(done).toMatchObject({ kind: "community", id: def.id, contributors: 2 });
  // 20 points de base (0,2 %) de la masse monétaire.
  const minted = Math.floor((supplyBefore * 20) / 10_000);

  expect(done?.kind === "community" ? done.minted : 0).toBe(minted);
  expect(economyStore.moneySupply(GUILD)).toBe(supplyBefore + minted);
  expect((await economy.pools(GUILD)).reserve).toBeGreaterThanOrEqual(reserveBefore + minted - 500_000);

  // Une fois faite, la quête ne recrée pas d'argent.
  service.note(GUILD, "c", def.metric, goal);
  await service.flush();

  expect(economyStore.moneySupply(GUILD)).toBe(supplyBefore + minted);
  expect(notices.filter((notice) => notice.kind === "community")).toHaveLength(1);
});

test("le plafond de création d'argent tient sur sept jours glissants", async () => {
  const { economy, economyStore } = setup();
  await economy.pools(GUILD);
  const supply = economyStore.moneySupply(GUILD);
  const first = await economy.mintCommunity(GUILD, 20);

  expect(first).toBe(Math.floor((supply * 20) / 10_000));
  expect(await economy.mintCommunity(GUILD, 20)).toBe(Math.floor(((supply + first) * 20) / 10_000) - first);
  expect(await economy.mintCommunity(GUILD, 0)).toBe(0);
});

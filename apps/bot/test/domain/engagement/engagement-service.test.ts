import { beforeEach, expect, test } from "bun:test";

import { MemoryEngagementStore } from "@/database/in-memory/memory-engagement-store.ts";
import { EngagementError } from "@/domain/engagement/engagement-error.ts";
import { EngagementService } from "@/domain/engagement/engagement-service.ts";

const GUILD = "g1";
let now = new Date("2026-12-19T10:00:00Z");
let reserve = 10_000;
let paid: { memberId: string; amount: number; key: string }[] = [];
let store: MemoryEngagementStore;
let service: EngagementService;

const economy = {
  pools: async () => ({ reserve }) as never,
  payReward: async (_guildId: string, memberId: string, amount: number, key: string) => {
    const given = Math.min(amount, reserve);

    reserve -= given;
    paid.push({ memberId, amount: given, key });

    return given;
  },
};

beforeEach(() => {
  now = new Date("2026-12-19T10:00:00Z");
  reserve = 10_000;
  paid = [];
  store = new MemoryEngagementStore();
  service = new EngagementService(
    store,
    economy,
    () => now,
    () => 0,
  );
});

const start = (overrides: Partial<Parameters<EngagementService["startGiveaway"]>[0]> = {}) =>
  service.startGiveaway({
    guildId: GUILD,
    channelId: "c1",
    hostId: "host",
    prize: "Un badge",
    coins: 0,
    winners: 1,
    durationMs: 3_600_000,
    requiredRoleId: null,
    ...overrides,
  });

const refused = async (action: () => Promise<unknown>): Promise<EngagementError> => {
  try {
    await action();
  } catch (error) {
    if (error instanceof EngagementError) {
      return error;
    }
  }

  throw new Error("expected an EngagementError");
};

test("un giveaway se tire une seule fois, et seuls les participants peuvent gagner", async () => {
  const giveaway = await start({ winners: 2 });

  await service.toggleEntry(giveaway.id, GUILD, "a", true);
  await service.toggleEntry(giveaway.id, GUILD, "b", true);
  await service.toggleEntry(giveaway.id, GUILD, "c", true);

  const result = await service.settle(giveaway.id);

  expect(result?.giveaway.winnerIds).toHaveLength(2);
  expect(result?.giveaway.status).toBe("ended");
  expect(await service.settle(giveaway.id)).toBeNull();
  expect(await refused(() => service.toggleEntry(giveaway.id, GUILD, "d", true))).toMatchObject({ code: "giveaway_closed" });
});

test("un second clic retire la participation ; un rôle manquant refuse", async () => {
  const giveaway = await start({ requiredRoleId: "r1" });

  expect(await service.toggleEntry(giveaway.id, GUILD, "a", true)).toBe("joined");
  expect(await service.toggleEntry(giveaway.id, GUILD, "a", true)).toBe("left");
  expect(await service.entryCount(giveaway.id)).toBe(0);
  expect(await refused(() => service.toggleEntry(giveaway.id, GUILD, "a", false))).toMatchObject({ code: "role_required" });
  expect(await refused(() => service.toggleEntry(giveaway.id, "autre-serveur", "a", true))).toMatchObject({ code: "giveaway_not_found" });
});

test("sans participant, le giveaway se termine sans gagnant ni pièce versée", async () => {
  const giveaway = await start({ coins: 100 });
  const result = await service.settle(giveaway.id);

  expect(result?.giveaway.winnerIds).toEqual([]);
  expect(paid).toEqual([]);
});

test("un lot en pièces vient de la réserve : un versement par gagnant, clé d'idempotence propre", async () => {
  const giveaway = await start({ coins: 400, winners: 2 });

  await service.toggleEntry(giveaway.id, GUILD, "a", true);
  await service.toggleEntry(giveaway.id, GUILD, "b", true);
  await service.settle(giveaway.id);

  expect(paid.map((entry) => entry.amount)).toEqual([400, 400]);
  expect(new Set(paid.map((entry) => entry.key)).size).toBe(2);
  expect(reserve).toBe(9_200);
});

test("les giveaways en pièces n'engagent pas plus du quart de la réserve, tous ensemble", async () => {
  await start({ coins: 1_000, winners: 2 });

  expect(await refused(() => start({ coins: 600, winners: 1 }))).toMatchObject({ code: "giveaway_coins_cap", detail: 500 });
  await start({ coins: 500, winners: 1 });
  expect(await refused(() => start({ coins: 1 }))).toMatchObject({ code: "giveaway_coins_cap", detail: 0 });
});

test("au plus cinq giveaways ouverts par serveur, durée et gagnants bornés", async () => {
  for (let index = 0; index < 5; index += 1) {
    await start();
  }

  expect(await refused(() => start())).toMatchObject({ code: "giveaway_limit", detail: 5 });
  expect(
    await refused(() =>
      service.startGiveaway({
        guildId: "g2",
        channelId: "c",
        hostId: "h",
        prize: "x",
        coins: 0,
        winners: 21,
        durationMs: 3_600_000,
        requiredRoleId: null,
      }),
    ),
  ).toMatchObject({ code: "giveaway_winners" });
  expect(
    await refused(() =>
      service.startGiveaway({
        guildId: "g2",
        channelId: "c",
        hostId: "h",
        prize: "x",
        coins: 0,
        winners: 1,
        durationMs: 1_000,
        requiredRoleId: null,
      }),
    ),
  ).toMatchObject({ code: "giveaway_duration" });
  expect(
    await refused(() =>
      service.startGiveaway({
        guildId: "g2",
        channelId: "c",
        hostId: "h",
        prize: "  ",
        coins: 0,
        winners: 1,
        durationMs: 3_600_000,
        requiredRoleId: null,
      }),
    ),
  ).toMatchObject({ code: "giveaway_prize" });
});

test("les giveaways échus sont ceux dont l'heure est passée, et un giveaway annulé ne se tire pas", async () => {
  const first = await start({ durationMs: 60_000 });
  const second = await start({ durationMs: 7_200_000 });

  expect(await service.dueGiveaways()).toEqual([]);
  now = new Date(now.getTime() + 61_000);
  expect((await service.dueGiveaways()).map((giveaway) => giveaway.id)).toEqual([first.id]);

  await service.cancel(second.id, GUILD);
  expect(await service.settle(second.id)).toBeNull();
  expect(await refused(() => service.cancel(second.id, GUILD))).toMatchObject({ code: "giveaway_closed" });
});

test("un nouveau tirage exclut les gagnants actuels et refuse les lots en pièces", async () => {
  const text = await start();

  await service.toggleEntry(text.id, GUILD, "a", true);
  await service.toggleEntry(text.id, GUILD, "b", true);
  expect(await refused(() => service.reroll(text.id, GUILD))).toMatchObject({ code: "giveaway_still_open" });
  const settled = await service.settle(text.id);
  const first = settled?.giveaway.winnerIds[0];
  const rerolled = await service.reroll(text.id, GUILD);

  expect(rerolled.winnerIds).toHaveLength(1);
  expect(rerolled.winnerIds[0]).not.toBe(first);

  const alone = await start();

  await service.toggleEntry(alone.id, GUILD, "solo", true);
  await service.settle(alone.id);
  expect(await refused(() => service.reroll(alone.id, GUILD))).toMatchObject({ code: "no_entrants" });

  const coins = await start({ coins: 10 });

  await service.toggleEntry(coins.id, GUILD, "a", true);
  await service.settle(coins.id);
  expect(await refused(() => service.reroll(coins.id, GUILD))).toMatchObject({ code: "giveaway_coins_reroll" });
});

test("un message épinglé : dix par serveur au plus, un seul remplacement par salon, republication espacée de 5 s", async () => {
  for (let index = 0; index < 10; index += 1) {
    await service.setSticky(GUILD, `c${index}`, "Règles");
  }

  expect(await refused(() => service.setSticky(GUILD, "c10", "x"))).toMatchObject({ code: "sticky_limit", detail: 10 });
  await service.setSticky(GUILD, "c0", "Règles mises à jour");
  expect((await service.stickyFor(GUILD, "c0"))?.content).toBe("Règles mises à jour");
  expect(await refused(() => service.setSticky(GUILD, "c1", "   "))).toMatchObject({ code: "sticky_missing" });

  expect(service.claimRepost("c0")).toBe(true);
  expect(service.claimRepost("c0")).toBe(false);
  now = new Date(now.getTime() + 5_001);
  expect(service.claimRepost("c0")).toBe(true);

  expect((await service.removeSticky(GUILD, "c0"))?.content).toBe("Règles mises à jour");
  expect(await service.removeSticky(GUILD, "c0")).toBeNull();
  expect(await service.stickyFor(GUILD, "c0")).toBeNull();
});

test("un anniversaire est souhaité une fois par jour ; le rôle part le lendemain", async () => {
  await service.setBirthday(GUILD, "m1", 12, 19, 2000);
  await service.setBirthday(GUILD, "m2", 12, 20, null);

  expect((await service.dueBirthdays()).map((birthday) => birthday.memberId)).toEqual(["m1"]);
  await service.markCelebrated(GUILD, "m1", true);
  expect(await service.dueBirthdays()).toEqual([]);
  expect(await service.expiredBirthdayRoles()).toEqual([]);

  now = new Date("2026-12-20T00:30:00Z");
  expect((await service.expiredBirthdayRoles()).map((birthday) => birthday.memberId)).toEqual(["m1"]);
  expect((await service.dueBirthdays()).map((birthday) => birthday.memberId)).toEqual(["m2"]);
  await service.clearBirthdayRole(GUILD, "m1");
  expect(await service.expiredBirthdayRoles()).toEqual([]);
});

test("une date impossible est refusée ; les prochains anniversaires sont triés par proximité", async () => {
  expect(await refused(() => service.setBirthday(GUILD, "m1", 2, 30, null))).toMatchObject({ code: "invalid_birthday" });

  await service.setBirthday(GUILD, "far", 11, 1, null);
  await service.setBirthday(GUILD, "soon", 12, 22, null);
  await service.setBirthday(GUILD, "today", 12, 19, null);

  expect((await service.upcomingBirthdays(GUILD, 10)).map((entry) => [entry.memberId, entry.inDays])).toEqual([
    ["today", 0],
    ["soon", 3],
    ["far", 317],
  ]);
});

test("/me forget efface l'anniversaire et les participations de ce membre seulement", async () => {
  const giveaway = await start();

  await service.toggleEntry(giveaway.id, GUILD, "a", true);
  await service.toggleEntry(giveaway.id, GUILD, "b", true);
  await service.setBirthday(GUILD, "a", 5, 5, null);
  await service.setBirthday(GUILD, "b", 6, 6, null);
  await service.forget(GUILD, "a");

  expect(await service.birthdayOf(GUILD, "a")).toBeNull();
  expect(await service.birthdayOf(GUILD, "b")).not.toBeNull();
  expect(await store.entrants(giveaway.id)).toEqual(["b"]);
});

test("le starboard : seuil et emoji validés, réglages relus après changement", async () => {
  expect(await refused(() => service.configureStarboard(GUILD, "c", 0, "⭐"))).toMatchObject({ code: "invalid_threshold" });
  expect(await refused(() => service.configureStarboard(GUILD, "c", 3, "star"))).toMatchObject({ code: "invalid_emoji" });

  expect((await service.settings(GUILD)).starboardChannelId).toBeNull();
  await service.configureStarboard(GUILD, "c9", 5, "🔥");
  expect(await service.settings(GUILD)).toMatchObject({ starboardChannelId: "c9", starboardThreshold: 5, starboardEmoji: "🔥" });
  await service.configureStarboard(GUILD, null, 5, "🔥");
  expect((await service.settings(GUILD)).starboardChannelId).toBeNull();
});

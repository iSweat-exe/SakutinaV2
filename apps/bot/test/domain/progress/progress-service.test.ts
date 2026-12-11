import { expect, test } from "bun:test";

import { MemoryProgressStore } from "@/database/in-memory/memory-progress-store.ts";
import { PROGRESS_SETTINGS_TTL_MS, ProgressService, type RewardPayer } from "@/domain/progress/progress-service.ts";
import { DEFAULT_PROGRESS_SETTINGS } from "@/domain/progress/progress-types.ts";

const GUILD = "g";

function setup(reserve = 1_000_000) {
  const clock = { now: Date.UTC(2026, 11, 1, 10) };
  const store = new MemoryProgressStore();
  const paid: Array<{ memberId: string; amount: number; key: string; reason: string }> = [];
  const state = { reserve };
  const payer: RewardPayer = {
    reserve: async () => state.reserve,
    mint: async () => 0,
    pay: async (_guild, memberId, amount, key, reason) => {
      if (paid.some((entry) => entry.key === key)) {
        return 0;
      }

      const given = Math.min(amount, state.reserve);
      state.reserve -= given;
      paid.push({ memberId, amount: given, key, reason });

      return given;
    },
  };
  const service = new ProgressService(store, payer, () => new Date(clock.now));

  return { clock, store, paid, state, service };
}

const open = (store: MemoryProgressStore, extra: Partial<typeof DEFAULT_PROGRESS_SETTINGS> = {}) =>
  store.configured.set(GUILD, { ...DEFAULT_PROGRESS_SETTINGS, enabled: true, ...extra });

test("progression coupée par défaut : aucun gain automatique", async () => {
  const { service, store } = setup();

  expect(await service.autoXp(GUILD, "a", "message")).toBeNull();
  expect(store.xp.size).toBe(0);
});

test("un message rapporte de l'XP, comptée dans l'heure et la source", async () => {
  const { service, store } = setup();
  open(store);

  const gain = await service.autoXp(GUILD, "a", "message");

  expect(gain).toMatchObject({ xp: 5, total: 5, levelUps: [] });
  expect(store.hourly).toEqual([{ guildId: GUILD, memberId: "a", hour: Date.UTC(2026, 11, 1, 10), source: "message", xp: 5 }]);
});

test("franchir un niveau verse une part de la réserve, et le journalise ; un niveau ne paie qu'une fois", async () => {
  const { service, store, paid } = setup(1_000_000);
  open(store);

  const gain = await service.grantXp(GUILD, "a", 100, "event");

  expect(gain.levelUps).toEqual([{ level: 1, coins: 200 }]);
  expect(paid).toEqual([{ memberId: "a", amount: 200, key: "level:g:a:1", reason: "level:1" }]);
  expect(store.events).toMatchObject([{ kind: "level_up", ref: "1", coins: 200, memberId: "a" }]);

  const again = await service.grantXp(GUILD, "a", 10, "event");
  expect(again.levelUps).toEqual([]);
  expect(paid).toHaveLength(1);
});

test("un gros gain franchit plusieurs niveaux : chacun paie", async () => {
  const { service, store, paid } = setup();
  open(store);

  const gain = await service.grantXp(GUILD, "a", 900, "quest");

  expect(gain.levelUps.map((up) => up.level)).toEqual([1, 2, 3]);
  expect(paid).toHaveLength(3);
});

test("le budget du jour borne les récompenses : une part de la réserve, jamais plus", async () => {
  const { service, store, paid } = setup(10_000);
  // 20 ‰ de 10 000 = 200 pièces par jour ; un niveau vaut au moins 20.
  open(store, { levelRewardMin: 150, levelRewardMax: 150 });

  const first = await service.grantXp(GUILD, "a", 100, "event");
  const second = await service.grantXp(GUILD, "b", 100, "event");

  expect(first.levelUps[0]!.coins).toBe(150);
  expect(second.levelUps[0]!.coins).toBe(50);
  expect(paid.reduce((sum, entry) => sum + entry.amount, 0)).toBeLessThanOrEqual(200);
});

test("le lendemain, un nouveau budget", async () => {
  const { service, store, clock } = setup(10_000);
  open(store, { levelRewardMin: 200, levelRewardMax: 200 });

  expect((await service.grantXp(GUILD, "a", 100, "event")).levelUps[0]!.coins).toBe(200);
  expect((await service.grantXp(GUILD, "b", 100, "event")).levelUps[0]!.coins).toBe(0);

  clock.now += 24 * 3_600_000;
  expect((await service.grantXp(GUILD, "c", 100, "event")).levelUps[0]!.coins).toBeGreaterThan(0);
});

test("progression coupée : les niveaux sont comptés mais rien n'est payé, ni plus tard", async () => {
  const { service, store, paid } = setup();

  const gain = await service.grantXp(GUILD, "a", 100, "event");
  expect(gain.levelUps).toEqual([{ level: 1, coins: 0 }]);

  open(store);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(paid).toEqual([]);
  expect(await store.claimLevels(GUILD, "a", 1)).toBe(1);
});

test("les réglages sont mis en cache quelques secondes", async () => {
  const { service, store, clock } = setup();

  expect((await service.settings(GUILD)).enabled).toBe(false);
  open(store);
  expect((await service.settings(GUILD)).enabled).toBe(false);
  clock.now += PROGRESS_SETTINGS_TTL_MS + 1;
  expect((await service.settings(GUILD)).enabled).toBe(true);
});

test("oublier un membre efface son XP par heure, sa chronologie et ses compteurs", async () => {
  const { service, store } = setup();
  open(store);
  await service.autoXp(GUILD, "a", "message");
  await service.grantXp(GUILD, "a", 100, "event");

  await service.forget(GUILD, "a");

  expect(store.hourly).toEqual([]);
  expect(store.events).toEqual([]);
  expect(store.xp.has("g:a")).toBe(false);
  expect((await service.autoXp(GUILD, "a", "message"))?.xp).toBe(5);
});

test("sans niveau franchi, aucune réservation de niveau n'est demandée à la base", async () => {
  const { service, store } = setup();
  open(store);
  let claims = 0;
  const claim = store.claimLevels.bind(store);
  store.claimLevels = (...args) => {
    claims++;

    return claim(...args);
  };

  await service.autoXp(GUILD, "a", "message");
  expect(claims).toBe(0);

  await service.grantXp(GUILD, "a", 5000, "event");
  expect(claims).toBe(1);
});

test("les écritures groupées couvrent tout le lot : compteurs de chaque membre, succès inclus", async () => {
  const { service, store } = setup();
  open(store);

  service.note(GUILD, "a", "messages", 3);
  service.note(GUILD, "b", "messages", 1);
  await service.flush();

  expect((await store.statsOf(GUILD, "a")).messages).toBe(3);
  expect((await store.statsOf(GUILD, "b")).messages).toBe(1);
});

test("un tableau de bord n'écrit que les compteurs de son membre", async () => {
  const { service, store } = setup();
  open(store);

  service.note(GUILD, "a", "messages", 2);
  service.note(GUILD, "b", "messages", 4);
  await service.achievementBoard(GUILD, "a");

  expect((await store.statsOf(GUILD, "a")).messages).toBe(2);
  expect((await store.statsOf(GUILD, "b")).messages ?? 0).toBe(0);

  await service.flush();
  expect((await store.statsOf(GUILD, "b")).messages).toBe(4);
});

import { expect, test } from "bun:test";

import { MemoryProgressStore } from "@/database/in-memory/memory-progress-store.ts";
import { messages } from "@/discord/messages.ts";
import { ACHIEVEMENTS, catalogEntries } from "@/domain/progress/catalog.ts";
import { ProgressService, type ProgressNotice, type RewardPayer } from "@/domain/progress/progress-service.ts";
import { DEFAULT_PROGRESS_SETTINGS } from "@/domain/progress/progress-types.ts";

const GUILD = "g";

function setup() {
  const store = new MemoryProgressStore();
  const paid: Array<{ memberId: string; amount: number; reason: string }> = [];
  const payer: RewardPayer = {
    reserve: async () => 10_000_000,
    mint: async () => 0,
    pay: async (_guild, memberId, amount, key, reason) => {
      if (paid.some((entry) => entry.reason === reason && entry.memberId === memberId)) {
        return 0;
      }

      paid.push({ memberId, amount, reason });

      return amount;
    },
  };
  const service = new ProgressService(store, payer, () => new Date(Date.UTC(2026, 11, 1, 10)));
  const notices: Exclude<ProgressNotice, { kind: "level" }>[] = [];

  service.onNotice((notice) => {
    if (notice.kind !== "level") {
      notices.push(notice);
    }
  });

  return { store, service, paid, notices };
}

const open = (store: MemoryProgressStore) => store.configured.set(GUILD, { ...DEFAULT_PROGRESS_SETTINGS, enabled: true });

test("chaque succès du catalogue a son texte français et ses textes anglais", () => {
  const ids = ACHIEVEMENTS.map((def) => def.id);

  expect(new Set(ids).size).toBe(ids.length);
  expect(Object.keys(messages.progress.achievementTexts).sort()).toEqual([...ids].sort());

  for (const def of ACHIEVEMENTS) {
    expect(def.en.name.length).toBeGreaterThan(0);
    expect(def.xp).toBeGreaterThan(0);
    expect(def.coins).toBeGreaterThan(0);
  }

  expect(catalogEntries().filter((entry) => entry.kind === "achievement")).toHaveLength(ids.length);
});

test("un compteur qui atteint son seuil débloque le succès, une seule fois, avec XP et pièces", async () => {
  const { service, store, paid, notices } = setup();
  open(store);

  service.note(GUILD, "a", "messages");
  await service.flush();
  await service.flush();

  expect(notices.map((notice) => notice.id)).toEqual(["first_words"]);
  expect(paid).toEqual([{ memberId: "a", amount: 20, reason: "achievement:first_words" }]);
  expect(store.xp.get(`${GUILD}:a`)).toBeGreaterThanOrEqual(10);
});

test("un serveur dont la progression est coupée ne compte rien", async () => {
  const { service, notices, paid } = setup();

  service.note(GUILD, "a", "messages", 5000);
  await service.flush();

  expect(notices).toEqual([]);
  expect(paid).toEqual([]);
});

test("le tableau des succès donne l'avancement et la part des membres", async () => {
  const { service, store } = setup();
  open(store);

  store.members.set(GUILD, 2);
  service.note(GUILD, "a", "messages", 40);
  service.note(GUILD, "b", "messages");
  await service.flush();
  const board = await service.achievementBoard(GUILD, "a");
  const first = board.items.find((item) => item.def.id === "first_words")!;
  const chatter = board.items.find((item) => item.def.id === "chatterbox")!;

  expect(first.unlockedAt).not.toBeNull();
  expect(chatter).toMatchObject({ unlockedAt: null, progress: 40 });
  expect(first.percent).toBeGreaterThan(0);
  expect(first.percent).toBeLessThanOrEqual(100);
});

test("/me forget efface compteurs et succès", async () => {
  const { service, store } = setup();
  open(store);

  service.note(GUILD, "a", "messages", 3);
  await service.flush();
  await service.forget(GUILD, "a");

  expect(await store.statsOf(GUILD, "a")).toEqual({});
  expect((await store.unlocksOf(GUILD, "a")).size).toBe(0);
});
